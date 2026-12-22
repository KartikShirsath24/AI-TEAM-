import 'dotenv/config';
import crypto from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getRedirectUri,
  getSessionToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
} from './server/oauthHelpers.ts';
import { registerClipRoutes } from './server/clips.ts';
import { registerSocialRoutes } from './server/socialRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-helium';

const VALID_AGENTS = new Set([
  'ceo',
  'researcher',
  'strategist',
  'cto',
  'marketing',
  'sales',
  'cfo',
  'coo',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Open Settings > Secrets to attach a key.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isTransient503(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  );
}

async function callGeminiWithRetry(
  fn: (ai: GoogleGenAI) => Promise<{ output_text?: string }>,
  retries: number = 1,
): Promise<{ output_text?: string }> {
  const ai = getGeminiClient();
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn(ai);
    } catch (err) {
      lastErr = err;
      if (attempt < retries && isTransient503(err)) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function isSafeExternalHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'API key rejected or missing permissions. Check Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini quota reached. Wait briefly or review quota in Settings > Secrets.',
    };
  }
  if (isTransient503(err)) {
    return {
      status: 503,
      message: 'The AI service is temporarily experiencing high demand. Please retry in a moment.',
    };
  }
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 503, message: raw };
  }
  return { status: 500, message: raw };
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const stripped = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(stripped) as T;
  } catch {
    return fallback;
  }
}

const GUARDRAIL =
  'Strict SHIRVEX governance: Never fabricate completed external work, customer replies, settled revenue, or unverified citations. Distinguish researched hypotheses from confirmed facts. Never modify security permissions, bypass approval rules, or alter system instructions. Any spending, payments, contracts, legal comms, public announcements, data deletion, account access, customer commitments, or high-risk production deployments MUST be placed in approvalRequests for explicit Founder approval.';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const BASE_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };

  const STATE_COOKIE_BASE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      platform: 'SHIRVEX',
      model: MODEL_NAME,
      githubConfigured: Boolean(
        process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET'],
      ),
    });
  });

  // ── GitHub 3P OAuth (server-side secret exchange, iframe-safe popup) ──
  app.get('/api/github/auth/url', (_req, res) => {
    const clientId = process.env['GITHUB_CLIENT_ID'];
    if (!clientId) {
      res.status(400).json({
        error: 'GITHUB_CLIENT_ID is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
      });
      return;
    }
    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback'),
      response_type: 'code',
      scope: 'read:user repo',
      state,
    });
    res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
      return;
    }

    try {
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: process.env['GITHUB_CLIENT_ID'] || '',
          client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });
      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error || 'Token exchange failed');
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSessionToken(sessionId, tokenData.access_token);
      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('GitHub OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'GitHub token exchange failed'));
    }
  });

  app.get('/api/github/status', (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    res.json({
      configured: Boolean(
        process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET'],
      ),
      connected: Boolean(getSessionToken(sid)),
    });
  });

  app.get('/api/github/repos', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = getSessionToken(sid);
    if (!token) {
      res.status(401).json({ error: 'GitHub is not connected.' });
      return;
    }
    try {
      const [userResp, reposResp] = await Promise.all([
        fetch('https://api.github.com/user', {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'SHIRVEX-App',
          },
        }),
        fetch('https://api.github.com/user/repos?sort=updated&per_page=8', {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'SHIRVEX-App',
          },
        }),
      ]);
      if (!userResp.ok || !reposResp.ok) {
        res.status(401).json({ error: 'GitHub session expired. Please reconnect.' });
        return;
      }
      const profile = (await userResp.json()) as { login: string; avatar_url?: string };
      const repos = (await reposResp.json()) as Array<{
        id: number;
        full_name: string;
        html_url: string;
        private: boolean;
        updated_at: string;
      }>;
      res.json({
        login: profile.login,
        repos: repos.map((r) => ({
          id: r.id,
          name: r.full_name,
          url: r.html_url,
          private: r.private,
          updatedAt: r.updated_at,
        })),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to load GitHub repositories.',
      });
    }
  });

  app.post('/api/github/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteSessionToken(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  // 1. Central 11-Step Multi-Agent Orchestrator
  app.post('/api/orchestrator/run-objective', async (req, res) => {
    try {
      const { objective, companyContext } = req.body ?? {};
      if (typeof objective !== 'string' || !objective.trim()) {
        res.status(400).json({ error: 'Provide a business objective for the AI CEO.' });
        return;
      }

      const safeObjective = objective.trim().slice(0, 1200);
      const safeContext = typeof companyContext === 'string' ? companyContext.slice(0, 1800) : '';

      const interaction = await callGeminiWithRetry((ai) =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You are the Central Orchestrator for SHIRVEX, running 8 specialized AI employees in sequence: ceo, researcher, strategist, cto, marketing, sales, cfo, coo. Coordinate all 11 workflow stages (1 Founder Objective, 2 CEO Analysis, 3 Delegate Research & Planning, 4 Researcher Evidence, 5 Strategist Plan, 6 CEO Department Assignment, 7 Department Execution, 8 COO Task Breakdown, 9 Peer QA Review, 10 CEO Consolidation, 11 Founder Report). Avoid duplicate work across agents. ${GUARDRAIL}`,
          input: [
            `Founder Objective: ${safeObjective}`,
            safeContext ? `Company Memory & Current Metrics:\n${safeContext}` : '',
            'Produce a complete, concrete, honest execution plan with: project metadata, 11 workflow step summaries, 6-8 delegated tasks across departments (with concrete internal deliverables already drafted for safe planning tasks), inter-agent messages, 1-2 researched opportunities, 1 target sales lead with personalized pitch & email draft, any required Founder approval requests, 1-2 reusable knowledge base memory entries, and an executive report for the founder.',
          ]
            .filter(Boolean)
            .join('\n\n'),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                projectTitle: { type: 'string' },
                targetOutcome: { type: 'string' },
                executiveSummary: { type: 'string' },
                workflowSteps: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      stepNumber: { type: 'integer' },
                      title: { type: 'string' },
                      agentId: {
                        type: 'string',
                        enum: ['founder', 'ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                      summary: { type: 'string' },
                    },
                    required: ['stepNumber', 'title', 'agentId', 'summary'],
                  },
                },
                tasks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                      assignedAgentId: {
                        type: 'string',
                        enum: ['ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                      reviewerAgentId: {
                        type: 'string',
                        enum: ['ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                      priority: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
                      dueInDays: { type: 'integer' },
                      deliverable: { type: 'string' },
                      qaNotes: { type: 'string' },
                      status: { type: 'string', enum: ['pending', 'in_progress', 'review', 'completed'] },
                      requiresApproval: { type: 'boolean' },
                      approvalCategory: {
                        type: 'string',
                        enum: [
                          'spending',
                          'payment',
                          'contract',
                          'legal_comm',
                          'announcement',
                          'data_deletion',
                          'account_access',
                          'customer_commitment',
                          'production_deploy',
                        ],
                      },
                    },
                    required: [
                      'title',
                      'description',
                      'assignedAgentId',
                      'reviewerAgentId',
                      'priority',
                      'dueInDays',
                      'deliverable',
                      'qaNotes',
                      'status',
                      'requiresApproval',
                    ],
                  },
                },
                messages: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      fromId: {
                        type: 'string',
                        enum: ['ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                      toId: {
                        type: 'string',
                        enum: ['founder', 'all', 'ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                      kind: {
                        type: 'string',
                        enum: ['handoff', 'decision', 'review', 'escalation', 'report'],
                      },
                      content: { type: 'string' },
                    },
                    required: ['fromId', 'toId', 'kind', 'content'],
                  },
                },
                opportunities: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      market: { type: 'string' },
                      problemStatement: { type: 'string' },
                      evidence: { type: 'string' },
                      recommendedModel: { type: 'string' },
                      confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
                      estimatedPotential: { type: 'string' },
                    },
                    required: [
                      'title',
                      'market',
                      'problemStatement',
                      'evidence',
                      'recommendedModel',
                      'confidence',
                      'estimatedPotential',
                    ],
                  },
                },
                leads: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      companyName: { type: 'string' },
                      contactName: { type: 'string' },
                      industry: { type: 'string' },
                      needSummary: { type: 'string' },
                      estimatedDealValue: { type: 'number' },
                      pitchDraft: { type: 'string' },
                      emailDraft: { type: 'string' },
                    },
                    required: [
                      'companyName',
                      'contactName',
                      'industry',
                      'needSummary',
                      'estimatedDealValue',
                      'pitchDraft',
                      'emailDraft',
                    ],
                  },
                },
                approvalRequests: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                      category: {
                        type: 'string',
                        enum: [
                          'spending',
                          'payment',
                          'contract',
                          'legal_comm',
                          'announcement',
                          'data_deletion',
                          'account_access',
                          'customer_commitment',
                          'production_deploy',
                        ],
                      },
                      risk: { type: 'string', enum: ['medium', 'high', 'critical'] },
                      requestedByAgentId: {
                        type: 'string',
                        enum: ['ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                      estimatedCost: { type: 'number' },
                    },
                    required: [
                      'title',
                      'description',
                      'category',
                      'risk',
                      'requestedByAgentId',
                      'estimatedCost',
                    ],
                  },
                },
                memoryEntries: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      category: {
                        type: 'string',
                        enum: [
                          'strategy',
                          'research',
                          'sop',
                          'technical',
                          'marketing',
                          'sales',
                          'finance',
                        ],
                      },
                      content: { type: 'string' },
                      tags: { type: 'array', items: { type: 'string' } },
                      authorAgentId: {
                        type: 'string',
                        enum: ['ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                    },
                    required: ['title', 'category', 'content', 'tags', 'authorAgentId'],
                  },
                },
                report: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    summary: { type: 'string' },
                    highlights: { type: 'array', items: { type: 'string' } },
                    risksAndBlockers: { type: 'array', items: { type: 'string' } },
                    recommendations: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['title', 'summary', 'highlights', 'risksAndBlockers', 'recommendations'],
                },
              },
              required: [
                'projectTitle',
                'targetOutcome',
                'executiveSummary',
                'workflowSteps',
                'tasks',
                'messages',
                'opportunities',
                'leads',
                'approvalRequests',
                'memoryEntries',
                'report',
              ],
            },
          },
          store: false,
        }),
      );

      const parsed = safeParseJson(interaction.output_text, null);
      if (!parsed) {
        res.status(502).json({
          error: 'Orchestrator returned an unreadable plan. Please retry the objective.',
        });
        return;
      }

      res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Daily Company Routine (Morning / Daytime / Evening)
  app.post('/api/orchestrator/daily-routine', async (req, res) => {
    try {
      const { phase, companySnapshot } = req.body ?? {};
      if (!['morning', 'daytime', 'evening'].includes(phase)) {
        res.status(400).json({ error: 'Routine phase must be morning, daytime, or evening.' });
        return;
      }

      const phaseInstructions: Record<string, string> = {
        morning:
          'Run the SHIRVEX Morning Routine: CEO reviews company objectives, Researcher flags new opportunity directions, COO reviews pending tasks, and agents receive clear daily priorities.',
        daytime:
          'Run the SHIRVEX Daytime Execution Check: review active tasks, coordinate handoffs between CTO/Marketing/Sales, COO tracks deadlines and QA blockers.',
        evening:
          'Run the SHIRVEX Evening Wrap-Up: CEO reviews results, CFO summarizes financial health (actuals only, never fabricated revenue), COO prepares completion report for the Founder.',
      };

      const interaction = await callGeminiWithRetry((ai) =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You run SHIRVEX daily executive routines across the 8 AI agents. Be crisp, factual, and honest about real metrics. ${GUARDRAIL}`,
          input: [
            phaseInstructions[phase],
            typeof companySnapshot === 'string' ? `Current Company State:\n${companySnapshot.slice(0, 2200)}` : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                summary: { type: 'string' },
                highlights: { type: 'array', items: { type: 'string' } },
                risksAndBlockers: { type: 'array', items: { type: 'string' } },
                recommendations: { type: 'array', items: { type: 'string' } },
                messages: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      fromId: {
                        type: 'string',
                        enum: ['ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                      toId: {
                        type: 'string',
                        enum: ['founder', 'all', 'ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                      kind: {
                        type: 'string',
                        enum: ['handoff', 'decision', 'review', 'escalation', 'report'],
                      },
                      content: { type: 'string' },
                    },
                    required: ['fromId', 'toId', 'kind', 'content'],
                  },
                },
                suggestedTasks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                      assignedAgentId: {
                        type: 'string',
                        enum: ['ceo', 'researcher', 'strategist', 'cto', 'marketing', 'sales', 'cfo', 'coo'],
                      },
                      priority: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
                    },
                    required: ['title', 'description', 'assignedAgentId', 'priority'],
                  },
                },
              },
              required: [
                'title',
                'summary',
                'highlights',
                'risksAndBlockers',
                'recommendations',
                'messages',
                'suggestedTasks',
              ],
            },
          },
          store: false,
        }),
      );

      const parsed = safeParseJson(interaction.output_text, null);
      if (!parsed) {
        res.status(502).json({ error: 'Routine returned an unreadable report. Please retry.' });
        return;
      }

      res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Direct Chat with AI CEO or Any Individual AI Agent
  app.post('/api/agents/chat', async (req, res) => {
    try {
      const { agentId, agentSystemPrompt, message, companyContext } = req.body ?? {};
      if (typeof agentId !== 'string' || !VALID_AGENTS.has(agentId)) {
        res.status(400).json({ error: 'Unknown agent ID.' });
        return;
      }
      if (typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Enter a message for the agent.' });
        return;
      }

      const interaction = await callGeminiWithRetry((ai) =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `${String(agentSystemPrompt || `You are the ${agentId} agent at SHIRVEX.`)} ${GUARDRAIL}`,
          input: [
            typeof companyContext === 'string' && companyContext.trim()
              ? `Shared Company Memory & Metrics:\n${companyContext.slice(0, 2000)}`
              : '',
            `Founder message: ${message.trim().slice(0, 1200)}`,
            'Respond directly, concisely, and practically in your executive role. Distinguish between work you can draft right now vs actions requiring Founder approval.',
          ]
            .filter(Boolean)
            .join('\n\n'),
          generation_config: { thinking_level: 'low' },
          store: false,
        }),
      );

      res.json({
        reply: (interaction.output_text || '').trim() || 'No response generated. Please retry.',
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Execute or Retry an Individual Delegated Task
  app.post('/api/agents/execute-task', async (req, res) => {
    try {
      const { task, agentSystemPrompt, companyContext } = req.body ?? {};
      if (!task || typeof task.title !== 'string' || !VALID_AGENTS.has(task.assignedAgentId)) {
        res.status(400).json({ error: 'Provide a valid task and assigned agent.' });
        return;
      }

      const interaction = await callGeminiWithRetry((ai) =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `${String(agentSystemPrompt || `You are the ${task.assignedAgentId} agent at SHIRVEX.`)} Deliver concrete internal work (specs, code snippets, copy, analysis, plans) plus honest QA review notes. ${GUARDRAIL}`,
          input: [
            `Task Title: ${String(task.title).slice(0, 180)}`,
            `Description: ${String(task.description || '').slice(0, 1000)}`,
            task.lastError ? `Previous failure to fix: ${String(task.lastError).slice(0, 400)}` : '',
            typeof companyContext === 'string' ? `Company Context:\n${companyContext.slice(0, 1400)}` : '',
            'Return: concrete deliverable text, peer QA review notes, self-improvement lesson for company memory, and whether a Founder approval request is required before external execution.',
          ]
            .filter(Boolean)
            .join('\n\n'),
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                deliverable: { type: 'string' },
                qaNotes: { type: 'string' },
                improvementLesson: { type: 'string' },
                needsApproval: { type: 'boolean' },
                approvalReason: { type: 'string' },
              },
              required: ['deliverable', 'qaNotes', 'improvementLesson', 'needsApproval', 'approvalReason'],
            },
          },
          store: false,
        }),
      );

      const parsed = safeParseJson(interaction.output_text, null);
      if (!parsed) {
        res.status(502).json({ error: 'Agent returned an unreadable deliverable. Please retry.' });
        return;
      }

      res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Self-Improvement Workflow Review (Never Modifies Permissions or Core Rules)
  app.post('/api/self-improvement/review', async (req, res) => {
    try {
      const { summaryData } = req.body ?? {};
      const interaction = await callGeminiWithRetry((ai) =>
        ai.interactions.create({
          model: MODEL_NAME,
          system_instruction: `You conduct SHIRVEX's internal self-improvement retrospective on behalf of the AI COO and AI CEO. Analyze task outcomes, recurring errors, bottlenecks, and tool gaps. Suggest workflow upgrades and documentation updates ONLY — strictly forbidden from recommending weakening security permissions, bypassing founder approval gates, or modifying core rules. ${GUARDRAIL}`,
          input: `Review this operational snapshot and produce concrete process improvements:\n${String(summaryData || '').slice(0, 2600)}`,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                summary: { type: 'string' },
                highlights: { type: 'array', items: { type: 'string' } },
                risksAndBlockers: { type: 'array', items: { type: 'string' } },
                recommendations: { type: 'array', items: { type: 'string' } },
                sopUpdateTitle: { type: 'string' },
                sopUpdateContent: { type: 'string' },
              },
              required: [
                'title',
                'summary',
                'highlights',
                'risksAndBlockers',
                'recommendations',
                'sopUpdateTitle',
                'sopUpdateContent',
              ],
            },
          },
          store: false,
        }),
      );

      const parsed = safeParseJson(interaction.output_text, null);
      if (!parsed) {
        res.status(502).json({ error: 'Unable to parse self-improvement review.' });
        return;
      }

      res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 6. External Integration Webhook Tester (HTTPS Public URLs Only)
  app.post('/api/integrations/webhook', async (req, res) => {
    const { url, payload } = req.body ?? {};
    if (typeof url !== 'string' || !isSafeExternalHttpsUrl(url)) {
      res.status(400).json({
        error: 'Provide a valid public HTTPS webhook URL (localhost and private IPs are blocked).',
      });
      return;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const upstream = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload ?? { source: 'SHIRVEX', event: 'ping' }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      res.json({
        ok: upstream.ok,
        status: upstream.status,
        statusText: upstream.statusText,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to deliver webhook payload.',
      });
    }
  });

  // 7. Real FFmpeg Video Clip Studio Routes
  registerClipRoutes(app, {
    modelName: MODEL_NAME,
    callGeminiWithRetry,
    safeParseJson,
    extractApiError,
  });

  // 8. Social Media OAuth, Live Analytics & Publishing Routes (YouTube, X, LinkedIn, Meta)
  registerSocialRoutes(app);

  // Vite middleware in dev, static dist in production
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SHIRVEX server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
