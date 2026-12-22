import type {
  ApprovalCategory,
  ApprovalRisk,
  MemoryCategory,
  MessageKind,
  RoutinePhase,
  ShirvexAgentId,
  ShirvexTask,
  TaskPriority,
} from '../types/shirvex';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const msg =
      typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export interface OrchestratorRunResponse {
  projectTitle: string;
  targetOutcome: string;
  executiveSummary: string;
  workflowSteps: Array<{
    stepNumber: number;
    title: string;
    agentId: ShirvexAgentId | 'founder';
    summary: string;
  }>;
  tasks: Array<{
    title: string;
    description: string;
    assignedAgentId: ShirvexAgentId;
    reviewerAgentId: ShirvexAgentId;
    priority: TaskPriority;
    dueInDays: number;
    deliverable: string;
    qaNotes: string;
    status: 'pending' | 'in_progress' | 'review' | 'completed';
    requiresApproval: boolean;
    approvalCategory?: ApprovalCategory;
  }>;
  messages: Array<{
    fromId: ShirvexAgentId;
    toId: ShirvexAgentId | 'founder' | 'all';
    kind: Exclude<MessageKind, 'objective' | 'founder_chat'>;
    content: string;
  }>;
  opportunities: Array<{
    title: string;
    market: string;
    problemStatement: string;
    evidence: string;
    recommendedModel: string;
    confidence: 'low' | 'medium' | 'high';
    estimatedPotential: string;
  }>;
  leads: Array<{
    companyName: string;
    contactName: string;
    industry: string;
    needSummary: string;
    estimatedDealValue: number;
    pitchDraft: string;
    emailDraft: string;
  }>;
  approvalRequests: Array<{
    title: string;
    description: string;
    category: ApprovalCategory;
    risk: ApprovalRisk;
    requestedByAgentId: ShirvexAgentId;
    estimatedCost: number;
  }>;
  memoryEntries: Array<{
    title: string;
    category: Exclude<MemoryCategory, 'self_improvement' | 'report'>;
    content: string;
    tags: string[];
    authorAgentId: ShirvexAgentId;
  }>;
  report: {
    title: string;
    summary: string;
    highlights: string[];
    risksAndBlockers: string[];
    recommendations: string[];
  };
}

export function runObjectiveOrchestration(params: {
  objective: string;
  companyContext: string;
}): Promise<OrchestratorRunResponse> {
  return postJson<OrchestratorRunResponse>('/api/orchestrator/run-objective', params);
}

export interface DailyRoutineResponse {
  title: string;
  summary: string;
  highlights: string[];
  risksAndBlockers: string[];
  recommendations: string[];
  messages: Array<{
    fromId: ShirvexAgentId;
    toId: ShirvexAgentId | 'founder' | 'all';
    kind: Exclude<MessageKind, 'objective' | 'founder_chat'>;
    content: string;
  }>;
  suggestedTasks: Array<{
    title: string;
    description: string;
    assignedAgentId: ShirvexAgentId;
    priority: TaskPriority;
  }>;
}

export function runDailyRoutineApi(params: {
  phase: RoutinePhase;
  companySnapshot: string;
}): Promise<DailyRoutineResponse> {
  return postJson<DailyRoutineResponse>('/api/orchestrator/daily-routine', params);
}

export function sendAgentChatApi(params: {
  agentId: ShirvexAgentId;
  agentSystemPrompt: string;
  message: string;
  companyContext: string;
}): Promise<{ reply: string }> {
  return postJson<{ reply: string }>('/api/agents/chat', params);
}

export interface ExecuteTaskResponse {
  deliverable: string;
  qaNotes: string;
  improvementLesson: string;
  needsApproval: boolean;
  approvalReason: string;
}

export function executeAgentTaskApi(params: {
  task: ShirvexTask;
  agentSystemPrompt: string;
  companyContext: string;
}): Promise<ExecuteTaskResponse> {
  return postJson<ExecuteTaskResponse>('/api/agents/execute-task', params);
}

export interface SelfImprovementResponse {
  title: string;
  summary: string;
  highlights: string[];
  risksAndBlockers: string[];
  recommendations: string[];
  sopUpdateTitle: string;
  sopUpdateContent: string;
}

export function runSelfImprovementApi(params: {
  summaryData: string;
}): Promise<SelfImprovementResponse> {
  return postJson<SelfImprovementResponse>('/api/self-improvement/review', params);
}

export function testWebhookApi(params: {
  url: string;
  payload?: unknown;
}): Promise<{ ok: boolean; status: number; statusText: string }> {
  return postJson('/api/integrations/webhook', params);
}
