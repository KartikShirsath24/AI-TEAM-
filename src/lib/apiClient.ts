import type { EfficiencyRating, MessageType } from '../types';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export async function runAgentThink(params: {
  agentName: string;
  role: string;
  systemPrompt: string;
  prompt: string;
  context?: string;
}): Promise<{ output: string; model: string }> {
  return postJson('/api/agents/think', params);
}

export interface CollaborateResponse {
  messages: Array<{
    fromAgentName: string;
    toAgentName: string;
    messageType: MessageType;
    content: string;
  }>;
  suggestedLead: {
    shouldCreate: boolean;
    companyName: string;
    contactName: string;
    industry: string;
    serviceType: string;
    dealValue: number;
  } | null;
}

export async function runSwarmCollaborate(params: {
  directive: string;
  channel: string;
  agentsSummary: string;
  revenueSnapshot: string;
}): Promise<CollaborateResponse> {
  return postJson('/api/agents/collaborate', params);
}

export interface AuditResponse {
  efficiencyRating: EfficiencyRating;
  alertsCount: number;
  summary: string;
  recommendations: string;
}

export async function runSupervisorAudit(params: {
  agents: string;
  leadsSummary: string;
  campaignsSummary: string;
  dailyRevenue: number;
  target: number;
}): Promise<AuditResponse> {
  return postJson('/api/agents/audit', params);
}

export async function generateAgentAsset(params: {
  kind: 'outreach' | 'hook';
  context: Record<string, unknown>;
}): Promise<{ content: string }> {
  return postJson('/api/agents/generate-asset', params);
}

export interface StartWorkResponse {
  notificationHeadline: string;
  notificationSummary: string;
  efficiencyRating: EfficiencyRating;
  recommendations: string;
  messages: Array<{
    fromAgentName: string;
    toAgentName: string;
    channel: 'civil-3d' | 'content-rewards' | 'sales-ops' | 'supervisor' | 'general';
    messageType: MessageType;
    content: string;
  }>;
  foundLead: {
    companyName: string;
    contactName: string;
    industry: string;
    serviceType: string;
    dealValue: number;
    outreachDraft: string;
    notes: string;
  };
  foundCampaign: {
    creatorName: string;
    platform: 'YouTube Shorts' | 'TikTok' | 'Instagram Reels' | 'X Video' | 'Whop Rewards';
    title: string;
    cpmRate: number;
    targetViews: number;
    hookScript: string;
  };
}

export async function runStartWorkCycle(params: {
  focus?: string;
  currentRevenue: number;
  target: number;
  existingLeadCount: number;
  existingCampaignCount: number;
}): Promise<StartWorkResponse> {
  return postJson('/api/agents/start-work', params);
}

export async function dispatchWebhookTest(params: {
  url: string;
  payload: Record<string, unknown>;
}): Promise<{ ok: boolean; status: number; statusText: string }> {
  return postJson('/api/integrations/webhook', params);
}
