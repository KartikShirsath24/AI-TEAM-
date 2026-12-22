import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  Briefcase,
  CheckSquare,
  Clapperboard,
  DollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Plug,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { ApprovalsView } from './components/shirvex/ApprovalsView';
import { ClipStudioView } from './components/shirvex/ClipStudioView';
import { CommsView } from './components/shirvex/CommsView';
import { FinanceView } from './components/shirvex/FinanceView';
import { IntegrationsView } from './components/shirvex/IntegrationsView';
import { MemoryReportsView } from './components/shirvex/MemoryReportsView';
import { OverviewView } from './components/shirvex/OverviewView';
import { SalesOpportunitiesView } from './components/shirvex/SalesOpportunitiesView';
import { TasksProjectsView } from './components/shirvex/TasksProjectsView';
import { WorkforceView } from './components/shirvex/WorkforceView';
import { createCleanShirvexState } from './data/shirvexAgents';
import {
  signInWithWorkspace,
  signOutWorkspace,
  subscribeWorkspaceAuth,
} from './lib/firebase';
import {
  executeAgentTaskApi,
  runDailyRoutineApi,
  runObjectiveOrchestration,
  runSelfImprovementApi,
  sendAgentChatApi,
} from './lib/shirvexApi';
import {
  buildCompanyContextSummary,
  loadCloudShirvexState,
  loadLocalShirvexState,
  resetLocalShirvexState,
  saveCloudShirvexState,
  saveLocalShirvexState,
} from './lib/shirvexStore';
import type {
  AgentMessage,
  ApprovalRequest,
  BusinessOpportunity,
  CompanyReport,
  ExecutionLogEntry,
  FinanceEntry,
  LeadStage,
  MemoryCategory,
  MemoryEntry,
  RoutinePhase,
  SalesLead,
  ShirvexAgentId,
  ShirvexCompanyState,
  ShirvexNavSection,
  ShirvexProject,
  ShirvexSettings,
  ShirvexTask,
  TaskPriority,
  TaskStatus,
} from './types/shirvex';
import {
  calculateFinancialSummary,
  calculateTaskMetrics,
  getTodayIsoDate,
  makeId,
  requiresFounderApproval,
  validateApprovalDecision,
} from './utils/shirvexLogic';

const HQ_IMAGE = '/src/assets/images/shirvex_hq_command_1797868836172.jpg';
const AVATAR_IMAGE = '/src/assets/images/avatar_awe_director_1797867457184.jpg';

const NAV_ITEMS: Array<{
  id: ShirvexNavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'workforce', label: 'AI Workforce', icon: Users },
  { id: 'tasks', label: 'Projects & Tasks', icon: CheckSquare },
  { id: 'comms', label: 'Agent Comms', icon: MessageSquare },
  { id: 'approvals', label: 'Approvals & Rules', icon: ShieldAlert },
  { id: 'sales', label: 'Sales & Opportunities', icon: Briefcase },
  { id: 'clips', label: 'Clip Studio', icon: Clapperboard },
  { id: 'finance', label: 'Finance & CFO', icon: DollarSign },
  { id: 'memory', label: 'Memory & Reports', icon: BookOpen },
  { id: 'integrations', label: 'Integrations', icon: Plug },
];

function addLog(
  logs: ExecutionLogEntry[],
  agentId: ExecutionLogEntry['agentId'],
  action: string,
  status: ExecutionLogEntry['status'],
  detail: string,
): ExecutionLogEntry[] {
  return [
    {
      id: makeId('log'),
      agentId,
      action,
      status,
      detail,
      timestamp: new Date().toISOString(),
    },
    ...logs,
  ].slice(0, 120);
}

function ShirvexApp() {
  const [user, setUser] = useState<User | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [enteredWorkspace, setEnteredWorkspace] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('autostart') === '1';
    } catch {
      return false;
    }
  });
  const [state, setState] = useState<ShirvexCompanyState>(() => loadLocalShirvexState());
  const [section, setSection] = useState<ShirvexNavSection>('overview');
  const [selectedChatAgent, setSelectedChatAgent] = useState<ShirvexAgentId>('ceo');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [banner, setBanner] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [orchestrating, setOrchestrating] = useState(false);
  const [runningRoutine, setRunningRoutine] = useState<RoutinePhase | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [reviewingImprovement, setReviewingImprovement] = useState(false);
  const cloudSyncTimer = useRef<number | null>(null);

  useEffect(() => {
    const unsub = subscribeWorkspaceAuth(async (nextUser, token) => {
      setUser(nextUser);
      setWorkspaceToken(token);
      setAuthReady(true);
      if (nextUser) {
        try {
          const remote = await loadCloudShirvexState(nextUser.uid);
          if (remote) {
            setState(remote);
          } else {
            const clean = createCleanShirvexState(nextUser.uid);
            await saveCloudShirvexState(nextUser.uid, clean);
            setState(clean);
          }
        } catch {
          setBanner({
            kind: 'error',
            text: 'Unable to sync cloud workspace right now. Continuing locally.',
          });
        }
      }
    });
    return () => unsub();
  }, []);

  const commitState = (updater: (prev: ShirvexCompanyState) => ShirvexCompanyState) => {
    setState((prev) => {
      const next = {
        ...updater(prev),
        updatedAt: new Date().toISOString(),
      };
      if (user) {
        if (cloudSyncTimer.current) window.clearTimeout(cloudSyncTimer.current);
        cloudSyncTimer.current = window.setTimeout(() => {
          void saveCloudShirvexState(user.uid, next).catch(() => {
            saveLocalShirvexState(next);
          });
        }, 400);
      } else {
        saveLocalShirvexState(next);
      }
      return next;
    });
  };

  const agentName = (id: string) =>
    id === 'founder'
      ? state.settings.founderName || 'Founder'
      : id === 'all'
        ? 'All Agents'
        : state.agents.find((a) => a.id === id)?.name ?? id;

  const handleSignIn = async () => {
    setBanner(null);
    try {
      const res = await signInWithWorkspace();
      setWorkspaceToken(res.accessToken);
      setEnteredWorkspace(true);
      setBanner({
        kind: 'info',
        text: 'Google Workspace connected (Gmail, Calendar, Drive, and Sheets).',
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Google sign-in failed.',
      });
    }
  };

  const handleSignOut = async () => {
    setWorkspaceToken(null);
    if (user) {
      await signOutWorkspace();
      setState(loadLocalShirvexState());
    }
    setEnteredWorkspace(false);
    setMobileMenuOpen(false);
  };

  // 1. Run Central 11-Step Multi-Agent Orchestrator
  const handleRunObjective = async (objective: string) => {
    setOrchestrating(true);
    setBanner(null);

    commitState((prev) => ({
      ...prev,
      agents: prev.agents.map((a) =>
        a.status === 'paused' ? a : { ...a, status: 'working' },
      ),
      messages: [
        {
          id: makeId('msg'),
          fromId: 'founder',
          fromName: prev.settings.founderName || 'Founder',
          toId: 'ceo',
          toName: 'AI CEO',
          kind: 'objective',
          content: objective,
          createdAt: new Date().toISOString(),
        },
        ...prev.messages,
      ],
      logs: addLog(prev.logs, 'orchestrator', 'Started 11-step objective', 'info', objective),
    }));

    try {
      const result = await runObjectiveOrchestration({
        objective,
        companyContext: buildCompanyContextSummary(state),
      });

      const nowIso = new Date().toISOString();
      const projectId = makeId('proj');

      const newProject: ShirvexProject = {
        id: projectId,
        title: result.projectTitle || objective.slice(0, 80),
        objective,
        status: 'active',
        leadAgentId: 'ceo',
        targetOutcome: result.targetOutcome,
        executiveSummary: result.executiveSummary,
        workflowSteps: result.workflowSteps.map((s) => ({
          stepNumber: s.stepNumber,
          title: s.title,
          agentId: s.agentId,
          status: 'completed',
          summary: s.summary,
          timestamp: nowIso,
        })),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const newTasks: ShirvexTask[] = result.tasks.map((t) => {
        const due = new Date();
        due.setDate(due.getDate() + Math.max(1, Number(t.dueInDays) || 2));
        return {
          id: makeId('task'),
          projectId,
          title: t.title,
          description: t.description,
          assignedAgentId: t.assignedAgentId,
          reviewerAgentId: t.reviewerAgentId,
          priority: t.priority,
          status: t.status,
          dueDate: due.toISOString().slice(0, 10),
          retryCount: 0,
          maxRetries: 2,
          deliverable: t.deliverable,
          qaNotes: t.qaNotes,
          lastError: '',
          requiresApproval: t.requiresApproval || requiresFounderApproval(t.approvalCategory, 0),
          approvalCategory: t.approvalCategory,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      });

      const newMessages: AgentMessage[] = result.messages.map((m, idx) => ({
        id: makeId(`msg-${idx}`),
        fromId: m.fromId,
        fromName: agentName(m.fromId),
        toId: m.toId,
        toName: agentName(m.toId),
        kind: m.kind,
        projectId,
        content: m.content,
        createdAt: new Date(Date.now() - idx * 500).toISOString(),
      }));

      const newOpps: BusinessOpportunity[] = result.opportunities.map((o) => ({
        id: makeId('opp'),
        title: o.title,
        market: o.market,
        problemStatement: o.problemStatement,
        evidence: o.evidence,
        recommendedModel: o.recommendedModel,
        confidence: o.confidence,
        estimatedPotential: o.estimatedPotential,
        status: 'discovered',
        discoveredBy: 'researcher',
        createdAt: nowIso,
      }));

      const newLeads: SalesLead[] = result.leads.map((l) => ({
        id: makeId('lead'),
        companyName: l.companyName,
        contactName: l.contactName,
        industry: l.industry,
        needSummary: l.needSummary,
        estimatedDealValue: Math.max(0, Number(l.estimatedDealValue) || 0),
        stage: 'researched',
        pitchDraft: l.pitchDraft,
        emailDraft: l.emailDraft,
        notes: 'Researched by AI Sales Manager. Awaiting founder review before outreach.',
        ownerAgentId: 'sales',
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      const newApprovals: ApprovalRequest[] = result.approvalRequests.map((a) => ({
        id: makeId('apr'),
        title: a.title,
        description: a.description,
        category: a.category,
        risk: a.risk,
        requestedByAgentId: a.requestedByAgentId,
        relatedProjectId: projectId,
        estimatedCost: Math.max(0, Number(a.estimatedCost) || 0),
        status: 'pending',
        founderNote: '',
        createdAt: nowIso,
      }));

      const newMemory: MemoryEntry[] = result.memoryEntries.map((m) => ({
        id: makeId('mem'),
        title: m.title,
        category: m.category,
        content: m.content,
        tags: m.tags,
        authorAgentId: m.authorAgentId,
        createdAt: nowIso,
      }));

      const finance = calculateFinancialSummary(state.finances);
      const allTasksCount = calculateTaskMetrics([...newTasks, ...state.tasks]);
      const newReport: CompanyReport = {
        id: makeId('rep'),
        type: 'executive',
        title: result.report.title,
        summary: result.report.summary,
        highlights: result.report.highlights,
        risksAndBlockers: result.report.risksAndBlockers,
        recommendations: result.report.recommendations,
        metricsSnapshot: {
          revenue: finance.totalRevenue,
          expenses: finance.totalExpenses,
          tasksCompleted: allTasksCount.completed,
          tasksPending: allTasksCount.pending + allTasksCount.inProgress,
          approvalsPending:
            state.approvals.filter((a) => a.status === 'pending').length + newApprovals.length,
        },
        createdAt: nowIso,
      };

      commitState((prev) => ({
        ...prev,
        projects: [newProject, ...prev.projects],
        tasks: [...newTasks, ...prev.tasks],
        messages: [...newMessages, ...prev.messages],
        opportunities: [...newOpps, ...prev.opportunities],
        leads: [...newLeads, ...prev.leads],
        approvals: [...newApprovals, ...prev.approvals],
        memory: [...newMemory, ...prev.memory],
        reports: [newReport, ...prev.reports],
        agents: prev.agents.map((a) => {
          const completedForAgent = newTasks.filter(
            (t) => t.assignedAgentId === a.id && t.status === 'completed',
          ).length;
          return {
            ...a,
            status: a.status === 'paused' ? 'paused' : 'idle',
            tasksCompleted: a.tasksCompleted + completedForAgent,
            lastSummary:
              a.id === 'ceo'
                ? result.executiveSummary.slice(0, 140)
                : newTasks.find((t) => t.assignedAgentId === a.id)?.title ?? a.lastSummary,
            updatedAt: nowIso,
          };
        }),
        logs: addLog(
          prev.logs,
          'orchestrator',
          'Completed 11-step orchestration',
          'success',
          `${newTasks.length} tasks, ${newApprovals.length} approvals queued`,
        ),
      }));

      setBanner({
        kind: 'info',
        text: `Objective orchestrated: "${newProject.title}" created ${newTasks.length} tasks, ${newOpps.length} opportunities, ${newLeads.length} leads, and ${newApprovals.length} approval requests.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Orchestration failed.';
      commitState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) =>
          a.status === 'working' ? { ...a, status: 'idle' } : a,
        ),
        logs: addLog(prev.logs, 'orchestrator', 'Objective failed', 'error', msg),
      }));
      setBanner({ kind: 'error', text: msg });
    } finally {
      setOrchestrating(false);
    }
  };

  // 2. Daily Routine Runner (Morning / Daytime / Evening)
  const handleRunRoutine = async (phase: RoutinePhase) => {
    setRunningRoutine(phase);
    setBanner(null);
    try {
      const result = await runDailyRoutineApi({
        phase,
        companySnapshot: buildCompanyContextSummary(state),
      });
      const nowIso = new Date().toISOString();
      const finance = calculateFinancialSummary(state.finances);
      const taskStats = calculateTaskMetrics(state.tasks);

      const newReport: CompanyReport = {
        id: makeId('rep'),
        type:
          phase === 'morning'
            ? 'daily_morning'
            : phase === 'daytime'
              ? 'daily_daytime'
              : 'daily_evening',
        title: result.title,
        summary: result.summary,
        highlights: result.highlights,
        risksAndBlockers: result.risksAndBlockers,
        recommendations: result.recommendations,
        metricsSnapshot: {
          revenue: finance.totalRevenue,
          expenses: finance.totalExpenses,
          tasksCompleted: taskStats.completed,
          tasksPending: taskStats.pending + taskStats.inProgress,
          approvalsPending: state.approvals.filter((a) => a.status === 'pending').length,
        },
        createdAt: nowIso,
      };

      const newMsgs: AgentMessage[] = result.messages.map((m, idx) => ({
        id: makeId(`rmsg-${idx}`),
        fromId: m.fromId,
        fromName: agentName(m.fromId),
        toId: m.toId,
        toName: agentName(m.toId),
        kind: m.kind,
        content: m.content,
        createdAt: nowIso,
      }));

      const newTasks: ShirvexTask[] = result.suggestedTasks.map((t) => ({
        id: makeId('task'),
        projectId: state.projects[0]?.id ?? 'daily-routine',
        title: t.title,
        description: t.description,
        assignedAgentId: t.assignedAgentId,
        reviewerAgentId: 'coo',
        priority: t.priority,
        status: 'pending',
        dueDate: getTodayIsoDate(),
        retryCount: 0,
        maxRetries: 2,
        deliverable: '',
        qaNotes: '',
        lastError: '',
        requiresApproval: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      }));

      commitState((prev) => ({
        ...prev,
        reports: [newReport, ...prev.reports],
        messages: [...newMsgs, ...prev.messages],
        tasks: [...newTasks, ...prev.tasks],
        settings: {
          ...prev.settings,
          lastAutoRunDates: {
            ...(prev.settings.lastAutoRunDates ?? {}),
            [phase]: getTodayIsoDate(),
          },
        },
        logs: addLog(prev.logs, 'coo', `Ran ${phase} routine`, 'success', result.title),
      }));
      setBanner({
        kind: 'info',
        text: `${phase.charAt(0).toUpperCase() + phase.slice(1)} routine complete: ${result.title}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Routine failed.';
      commitState((prev) => ({
        ...prev,
        logs: addLog(prev.logs, 'coo', `Failed ${phase} routine`, 'error', msg),
      }));
      setBanner({ kind: 'error', text: msg });
    } finally {
      setRunningRoutine(null);
    }
  };

  // Automatic Daily Routine Scheduler (runs enabled phases once per day while open)
  useEffect(() => {
    if (!enteredWorkspace && !user) return;
    const checkSchedule = () => {
      if (runningRoutine || orchestrating) return;
      const now = new Date();
      const today = getTodayIsoDate(now);
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const times = state.settings.scheduleTimes ?? {
        morning: '09:00',
        daytime: '14:00',
        evening: '18:00',
      };
      const phases: RoutinePhase[] = ['morning', 'daytime', 'evening'];
      for (const phase of phases) {
        if (!state.settings.scheduleEnabled[phase]) continue;
        if (state.settings.lastAutoRunDates?.[phase] === today) continue;
        if (hhmm === times[phase]) {
          void handleRunRoutine(phase);
          break;
        }
      }
    };
    const timer = window.setInterval(checkSchedule, 30_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enteredWorkspace, user, runningRoutine, orchestrating, state.settings.scheduleEnabled, state.settings.scheduleTimes, state.settings.lastAutoRunDates]);

  // 3. Direct Chat with CEO or Any Agent
  const handleSendChat = async (agentId: ShirvexAgentId, text: string) => {
    const agent = state.agents.find((a) => a.id === agentId);
    if (!agent) return;
    setChatBusy(true);
    setBanner(null);

    const userMsg: AgentMessage = {
      id: makeId('msg'),
      fromId: 'founder',
      fromName: state.settings.founderName || 'Founder',
      toId: agentId,
      toName: agent.name,
      kind: 'founder_chat',
      content: text,
      createdAt: new Date().toISOString(),
    };

    commitState((prev) => ({
      ...prev,
      messages: [userMsg, ...prev.messages],
      agents: prev.agents.map((a) => (a.id === agentId ? { ...a, status: 'working' } : a)),
    }));

    try {
      const res = await sendAgentChatApi({
        agentId,
        agentSystemPrompt: agent.systemPrompt,
        message: text,
        companyContext: buildCompanyContextSummary(state),
      });

      const replyMsg: AgentMessage = {
        id: makeId('msg'),
        fromId: agentId,
        fromName: agent.name,
        toId: 'founder',
        toName: state.settings.founderName || 'Founder',
        kind: 'founder_chat',
        content: res.reply,
        createdAt: new Date().toISOString(),
      };

      commitState((prev) => ({
        ...prev,
        messages: [replyMsg, ...prev.messages],
        agents: prev.agents.map((a) =>
          a.id === agentId
            ? { ...a, status: 'idle', lastSummary: res.reply.slice(0, 140) }
            : a,
        ),
        logs: addLog(prev.logs, agentId, 'Replied to Founder', 'success', text.slice(0, 60)),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Chat failed.';
      commitState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) => (a.id === agentId ? { ...a, status: 'idle' } : a)),
        logs: addLog(prev.logs, agentId, 'Chat error', 'error', msg),
      }));
      setBanner({ kind: 'error', text: msg });
    } finally {
      setChatBusy(false);
    }
  };

  // 4. Execute or Retry Individual Task with Retry Limits & Auto-Escalation
  const handleExecuteTask = async (taskId: string) => {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const agent = state.agents.find((a) => a.id === task.assignedAgentId);
    if (!agent) return;

    setBusyTaskId(taskId);
    setBanner(null);
    commitState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, status: 'in_progress' } : t,
      ),
      agents: prev.agents.map((a) => (a.id === agent.id ? { ...a, status: 'working' } : a)),
    }));

    try {
      const res = await executeAgentTaskApi({
        task,
        agentSystemPrompt: agent.systemPrompt,
        companyContext: buildCompanyContextSummary(state),
      });

      const nowIso = new Date().toISOString();
      const extraApproval: ApprovalRequest | null = res.needsApproval
        ? {
            id: makeId('apr'),
            title: `Approval needed: ${task.title}`,
            description: res.approvalReason || 'Agent flagged this task as requiring Founder approval before external action.',
            category: task.approvalCategory ?? 'customer_commitment',
            risk: 'high',
            requestedByAgentId: agent.id,
            relatedTaskId: task.id,
            relatedProjectId: task.projectId,
            estimatedCost: 0,
            status: 'pending',
            founderNote: '',
            createdAt: nowIso,
          }
        : null;

      commitState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: res.needsApproval ? 'review' : 'completed',
                deliverable: res.deliverable,
                qaNotes: res.qaNotes,
                lastError: '',
                updatedAt: nowIso,
              }
            : t,
        ),
        approvals: extraApproval ? [extraApproval, ...prev.approvals] : prev.approvals,
        memory: res.improvementLesson
          ? [
              {
                id: makeId('mem'),
                title: `Lesson: ${task.title}`,
                category: 'self_improvement',
                content: res.improvementLesson,
                tags: [agent.id, 'lesson'],
                authorAgentId: agent.id,
                createdAt: nowIso,
              },
              ...prev.memory,
            ]
          : prev.memory,
        agents: prev.agents.map((a) =>
          a.id === agent.id
            ? {
                ...a,
                status: 'idle',
                tasksCompleted: a.tasksCompleted + (res.needsApproval ? 0 : 1),
                lastSummary: `Delivered: ${task.title}`,
              }
            : a,
        ),
        logs: addLog(
          prev.logs,
          agent.id,
          res.needsApproval ? 'Task held for approval' : 'Task completed',
          res.needsApproval ? 'warning' : 'success',
          task.title,
        ),
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution failed.';
      const nextRetry = task.retryCount + 1;
      const shouldEscalate = nextRetry >= task.maxRetries;

      commitState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                retryCount: nextRetry,
                status: shouldEscalate ? 'escalated' : 'failed',
                lastError: msg,
                updatedAt: new Date().toISOString(),
              }
            : t,
        ),
        agents: prev.agents.map((a) =>
          a.id === agent.id ? { ...a, status: 'idle', tasksFailed: a.tasksFailed + 1 } : a,
        ),
        logs: addLog(
          prev.logs,
          agent.id,
          shouldEscalate ? 'Task escalated after max retries' : 'Task failed',
          'error',
          `${task.title} (${nextRetry}/${task.maxRetries}) — ${msg}`,
        ),
      }));
      setBanner({
        kind: 'error',
        text: shouldEscalate
          ? `${task.title} reached max retries (${nextRetry}/${task.maxRetries}) and was escalated to Founder.`
          : msg,
      });
    } finally {
      setBusyTaskId(null);
    }
  };

  // 5. Self-Improvement Review
  const handleRunSelfImprovement = async () => {
    setReviewingImprovement(true);
    setBanner(null);
    try {
      const summaryData = buildCompanyContextSummary(state);
      const res = await runSelfImprovementApi({ summaryData });
      const nowIso = new Date().toISOString();
      const finance = calculateFinancialSummary(state.finances);
      const taskStats = calculateTaskMetrics(state.tasks);

      commitState((prev) => ({
        ...prev,
        reports: [
          {
            id: makeId('rep'),
            type: 'self_improvement',
            title: res.title,
            summary: res.summary,
            highlights: res.highlights,
            risksAndBlockers: res.risksAndBlockers,
            recommendations: res.recommendations,
            metricsSnapshot: {
              revenue: finance.totalRevenue,
              expenses: finance.totalExpenses,
              tasksCompleted: taskStats.completed,
              tasksPending: taskStats.pending + taskStats.inProgress,
              approvalsPending: prev.approvals.filter((a) => a.status === 'pending').length,
            },
            createdAt: nowIso,
          },
          ...prev.reports,
        ],
        memory: [
          {
            id: makeId('mem'),
            title: res.sopUpdateTitle,
            category: 'self_improvement',
            content: res.sopUpdateContent,
            tags: ['sop', 'self-improvement'],
            authorAgentId: 'coo',
            createdAt: nowIso,
          },
          ...prev.memory,
        ],
        logs: addLog(prev.logs, 'coo', 'Completed self-improvement review', 'success', res.title),
      }));
      setBanner({ kind: 'info', text: `Self-improvement review added: ${res.title}.` });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to run self-improvement review.',
      });
    } finally {
      setReviewingImprovement(false);
    }
  };

  const handleDecideApproval = (
    requestId: string,
    decision: 'approved' | 'rejected',
    note: string,
  ) => {
    const req = state.approvals.find((a) => a.id === requestId);
    if (!req) return;
    const check = validateApprovalDecision(req, decision);
    if (!check.valid) {
      setBanner({ kind: 'error', text: check.error ?? 'Invalid decision.' });
      return;
    }

    commitState((prev) => ({
      ...prev,
      approvals: prev.approvals.map((a) =>
        a.id === requestId
          ? {
              ...a,
              status: decision,
              founderNote: note.trim(),
              decidedAt: new Date().toISOString(),
            }
          : a,
      ),
      logs: addLog(
        prev.logs,
        'founder',
        `${decision === 'approved' ? 'Approved' : 'Rejected'} request`,
        decision === 'approved' ? 'success' : 'warning',
        req.title,
      ),
    }));
  };

  const handleLeadStageChange = (leadId: string, nextStage: LeadStage) => {
    const lead = state.leads.find((l) => l.id === leadId);
    if (!lead || lead.stage === 'won' || lead.stage === 'lost') return;
    const nowIso = new Date().toISOString();

    commitState((prev) => ({
      ...prev,
      leads: prev.leads.map((l) =>
        l.id === leadId ? { ...l, stage: nextStage, updatedAt: nowIso } : l,
      ),
      finances:
        nextStage === 'won' && lead.estimatedDealValue > 0
          ? [
              {
                id: makeId('fin'),
                type: 'revenue',
                category: 'Sales Close',
                source: lead.companyName,
                amount: lead.estimatedDealValue,
                description: `Founder confirmed deal closed (${lead.contactName})`,
                recordedDate: getTodayIsoDate(),
                relatedLeadId: lead.id,
                createdAt: nowIso,
              },
              ...prev.finances,
            ]
          : prev.finances,
      logs: addLog(
        prev.logs,
        'founder',
        `Updated lead stage to ${nextStage}`,
        nextStage === 'won' ? 'success' : 'info',
        lead.companyName,
      ),
    }));
  };

  const handleCreateLead = (draft: {
    companyName: string;
    contactName: string;
    industry: string;
    needSummary: string;
    estimatedDealValue: number;
  }) => {
    const nowIso = new Date().toISOString();
    commitState((prev) => ({
      ...prev,
      leads: [
        {
          id: makeId('lead'),
          ...draft,
          stage: 'researched',
          pitchDraft: '',
          emailDraft: '',
          notes: '',
          ownerAgentId: 'sales',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        ...prev.leads,
      ],
      logs: addLog(prev.logs, 'founder', 'Added CRM lead', 'info', draft.companyName),
    }));
  };

  const handleCreateTask = (draft: {
    title: string;
    description: string;
    assignedAgentId: ShirvexAgentId;
    priority: TaskPriority;
    dueDate: string;
    projectId: string;
  }) => {
    const nowIso = new Date().toISOString();
    commitState((prev) => ({
      ...prev,
      tasks: [
        {
          id: makeId('task'),
          projectId: draft.projectId,
          title: draft.title,
          description: draft.description,
          assignedAgentId: draft.assignedAgentId,
          reviewerAgentId: 'coo',
          priority: draft.priority,
          status: 'pending',
          dueDate: draft.dueDate,
          retryCount: 0,
          maxRetries: 2,
          deliverable: '',
          qaNotes: '',
          lastError: '',
          requiresApproval: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        ...prev.tasks,
      ],
      logs: addLog(prev.logs, 'founder', 'Created task', 'info', draft.title),
    }));
  };

  const handleUpdateTaskStatus = (taskId: string, status: TaskStatus) => {
    commitState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, status, updatedAt: new Date().toISOString() } : t,
      ),
      logs: addLog(prev.logs, 'founder', `Set task ${status}`, 'info', taskId),
    }));
  };

  const handleAddFinanceEntry = (entry: Omit<FinanceEntry, 'id' | 'createdAt'>) => {
    const nowIso = new Date().toISOString();
    commitState((prev) => ({
      ...prev,
      finances: [{ ...entry, id: makeId('fin'), createdAt: nowIso }, ...prev.finances],
      logs: addLog(prev.logs, 'founder', `Recorded ${entry.type}`, 'info', `${entry.source} ($${entry.amount})`),
    }));
  };

  const handleAddMemory = (draft: {
    title: string;
    category: MemoryCategory;
    content: string;
    tags: string[];
  }) => {
    commitState((prev) => ({
      ...prev,
      memory: [
        {
          id: makeId('mem'),
          ...draft,
          authorAgentId: 'founder',
          createdAt: new Date().toISOString(),
        },
        ...prev.memory,
      ],
      logs: addLog(prev.logs, 'founder', 'Added company memory', 'info', draft.title),
    }));
  };

  const handleToggleAgentPause = (id: ShirvexAgentId) => {
    commitState((prev) => ({
      ...prev,
      agents: prev.agents.map((a) =>
        a.id === id ? { ...a, status: a.status === 'paused' ? 'idle' : 'paused' } : a,
      ),
    }));
  };

  const handleQueueClipApproval = (draft: {
    title: string;
    description: string;
    aspectRatio: string;
    durationSeconds: number;
    caption: string;
  }) => {
    const nowIso = new Date().toISOString();
    const approval: ApprovalRequest = {
      id: makeId('apr'),
      title: `Publish clip: ${draft.title}`,
      description: draft.caption
        ? `${draft.description}\n\nCaption draft:\n${draft.caption}`
        : draft.description,
      category: 'announcement',
      risk: 'medium',
      requestedByAgentId: 'marketing',
      estimatedCost: 0,
      status: 'pending',
      founderNote: '',
      createdAt: nowIso,
    };
    commitState((prev) => ({
      ...prev,
      approvals: [approval, ...prev.approvals],
      logs: addLog(
        prev.logs,
        'marketing',
        'Queued clip for approval',
        'info',
        `${draft.title} (${draft.aspectRatio}, ${draft.durationSeconds}s)`,
      ),
    }));
  };

  const handleSaveSettings = (nextSettings: ShirvexSettings) => {
    commitState((prev) => ({ ...prev, settings: nextSettings }));
  };

  const handleResetWorkspace = () => {
    if (user) {
      const clean = createCleanShirvexState(user.uid);
      setState(clean);
      void saveCloudShirvexState(user.uid, clean);
    } else {
      setState(resetLocalShirvexState());
    }
    setBanner({ kind: 'info', text: 'SHIRVEX reset to a clean $0 company state.' });
  };

  const pendingApprovalsCount = state.approvals.filter((a) => a.status === 'pending').length;

  // Landing Page (before entering Control Center)
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center text-sm text-slate-600">
        Loading SHIRVEX...
      </div>
    );
  }

  if (!enteredWorkspace && !user) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] text-slate-900 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-bold tracking-tight text-slate-900">
              SHIRVEX
            </span>
            <span className="text-xs text-slate-500 hidden sm:inline">
              Autonomous AI Company
            </span>
          </div>
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600">
            <button type="button" onClick={() => { setSection('workforce'); setEnteredWorkspace(true); }} className="hover:text-slate-900">
              8 AI Agents
            </button>
            <button type="button" onClick={() => { setSection('tasks'); setEnteredWorkspace(true); }} className="hover:text-slate-900">
              Orchestrator
            </button>
            <button type="button" onClick={() => { setSection('approvals'); setEnteredWorkspace(true); }} className="hover:text-slate-900">
              Governance
            </button>
            <button type="button" onClick={() => { setSection('memory'); setEnteredWorkspace(true); }} className="hover:text-slate-900">
              Memory
            </button>
          </nav>
          <button
            type="button"
            onClick={() => setEnteredWorkspace(true)}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
          >
            Open Control Center
          </button>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="text-xs font-medium text-slate-500">
              SHIRVEX Founder Control Center
            </div>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1]">
              One founder. Eight AI executives. Full control.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Operate a real multi-agent company powered by an AI CEO, Researcher,
              Business Strategist, CTO, Marketing, Sales, CFO, and COO. Delegate
              objectives through an 11-step orchestration workflow while every spending,
              contract, and high-risk action waits for your approval.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <GoogleSignInButton
                onClick={() => void handleSignIn()}
                label="Sign in with Google"
              />
              <button
                type="button"
                onClick={() => setEnteredWorkspace(true)}
                className="px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                Start Clean ($0 Workspace)
              </button>
            </div>
            {banner && (
              <p className="text-xs text-red-700">{banner.text}</p>
            )}
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="aspect-[16/10] bg-slate-900 overflow-hidden">
              <img
                src={HQ_IMAGE}
                alt="SHIRVEX architectural command room"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 grid grid-cols-3 gap-4 border-t border-slate-100">
              <div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">8</div>
                <div className="text-xs text-slate-500 mt-0.5">AI Employees</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">11</div>
                <div className="text-xs text-slate-500 mt-0.5">Workflow Steps</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">$0</div>
                <div className="text-xs text-slate-500 mt-0.5">Fake Data</div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === section)?.label ?? 'Overview';

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-slate-100 flex flex-col justify-center">
          <div className="text-base font-bold tracking-tight text-slate-900">
            {state.settings.companyName || 'SHIRVEX'}
          </div>
          <div className="text-[11px] text-slate-500">Autonomous AI Company</div>
        </div>

        <nav aria-label="Control center navigation" className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-md transition-colors ${
                  active
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'approvals' && pendingApprovalsCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-700">
                    {pendingApprovalsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 flex items-center gap-2.5">
          <img
            src={AVATAR_IMAGE}
            alt="Founder"
            className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {user?.displayName || state.settings.founderName || 'Founder'}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {user ? 'Cloud Synced' : 'Local Preview'}
            </div>
          </div>
          <button
            type="button"
            aria-label="Sign out of control center"
            onClick={() => void handleSignOut()}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 bg-white h-full flex flex-col border-r border-slate-200">
            <div className="h-16 px-5 border-b border-slate-100 flex items-center justify-between">
              <span className="font-bold text-slate-900">SHIRVEX</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium rounded-md ${
                      section === item.id ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.id === 'approvals' && pendingApprovalsCount > 0 && (
                      <span className="font-mono text-amber-700 font-semibold">
                        {pendingApprovalsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-700 rounded-md hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-500 truncate">
              SHIRVEX <span className="text-slate-300 mx-1">/</span>
              <span className="text-slate-900 font-semibold">{currentNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!user && (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="hidden sm:inline-flex px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                Sync with Google
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedChatAgent('ceo');
                setSection('workforce');
              }}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
            >
              Talk to CEO
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto space-y-5">
          {banner && (
            <div
              role="status"
              className={`px-4 py-3 rounded-md border text-xs flex items-center justify-between gap-3 ${
                banner.kind === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
              }`}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setBanner(null)}
                className="p-0.5 hover:opacity-70"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {section === 'overview' && (
            <OverviewView
              state={state}
              orchestrating={orchestrating}
              runningRoutine={runningRoutine}
              onRunObjective={handleRunObjective}
              onRunRoutine={handleRunRoutine}
              onNavigate={setSection}
              onOpenAgentChat={(id) => {
                setSelectedChatAgent(id);
                setSection('workforce');
              }}
            />
          )}

          {section === 'workforce' && (
            <WorkforceView
              agents={state.agents}
              messages={state.messages}
              selectedAgentId={selectedChatAgent}
              chatBusy={chatBusy}
              onSelectAgent={setSelectedChatAgent}
              onTogglePause={handleToggleAgentPause}
              onSendChat={handleSendChat}
            />
          )}

          {section === 'tasks' && (
            <TasksProjectsView
              agents={state.agents}
              projects={state.projects}
              tasks={state.tasks}
              busyTaskId={busyTaskId}
              onExecuteTask={handleExecuteTask}
              onUpdateTaskStatus={handleUpdateTaskStatus}
              onCreateTask={handleCreateTask}
            />
          )}

          {section === 'comms' && <CommsView messages={state.messages} />}

          {section === 'approvals' && (
            <ApprovalsView
              approvals={state.approvals}
              agents={state.agents}
              onDecideApproval={handleDecideApproval}
            />
          )}

          {section === 'sales' && (
            <SalesOpportunitiesView
              opportunities={state.opportunities}
              leads={state.leads}
              onLeadStageChange={handleLeadStageChange}
              onCreateLead={handleCreateLead}
            />
          )}

          {section === 'clips' && (
            <ClipStudioView
              workspaceToken={workspaceToken}
              onConnectGoogle={handleSignIn}
              onQueueApproval={handleQueueClipApproval}
            />
          )}

          {section === 'finance' && (
            <FinanceView
              entries={state.finances}
              monthlyBudgetLimit={state.settings.monthlyBudgetLimit}
              dailyRevenueTarget={state.settings.dailyRevenueTarget}
              onAddEntry={handleAddFinanceEntry}
            />
          )}

          {section === 'memory' && (
            <MemoryReportsView
              memory={state.memory}
              reports={state.reports}
              logs={state.logs}
              reviewingImprovement={reviewingImprovement}
              onRunSelfImprovement={handleRunSelfImprovement}
              onAddMemory={handleAddMemory}
            />
          )}

          {section === 'integrations' && (
            <IntegrationsView
              settings={state.settings}
              isCloudSynced={Boolean(user)}
              workspaceToken={workspaceToken}
              finances={state.finances}
              leads={state.leads}
              reports={state.reports}
              onConnectGoogle={handleSignIn}
              onSaveSettings={handleSaveSettings}
              onResetWorkspace={handleResetWorkspace}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ShirvexApp />
    </ErrorBoundary>
  );
}
