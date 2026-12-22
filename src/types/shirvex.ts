export type ShirvexAgentId =
  | 'ceo'
  | 'researcher'
  | 'strategist'
  | 'cto'
  | 'marketing'
  | 'sales'
  | 'cfo'
  | 'coo';

export type ShirvexAgentStatus = 'idle' | 'working' | 'reviewing' | 'paused' | 'error';

export type ShirvexNavSection =
  | 'overview'
  | 'workforce'
  | 'tasks'
  | 'comms'
  | 'approvals'
  | 'sales'
  | 'clips'
  | 'finance'
  | 'memory'
  | 'integrations';

export type TaskStatus =
  | 'pending'
  | 'in_progress'
  | 'review'
  | 'completed'
  | 'failed'
  | 'escalated';

export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

export type ProjectStatus = 'planning' | 'active' | 'review' | 'completed' | 'blocked';

export type RoutinePhase = 'morning' | 'daytime' | 'evening';

export type ApprovalCategory =
  | 'spending'
  | 'payment'
  | 'contract'
  | 'legal_comm'
  | 'announcement'
  | 'data_deletion'
  | 'account_access'
  | 'customer_commitment'
  | 'production_deploy';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type ApprovalRisk = 'medium' | 'high' | 'critical';

export type MessageKind =
  | 'objective'
  | 'handoff'
  | 'decision'
  | 'review'
  | 'escalation'
  | 'report'
  | 'founder_chat';

export type OpportunityStatus = 'discovered' | 'validated' | 'proposed' | 'pursuing' | 'archived';

export type LeadStage = 'researched' | 'contacted' | 'negotiating' | 'won' | 'lost';

export type FinanceEntryType = 'revenue' | 'expense';

export type MemoryCategory =
  | 'strategy'
  | 'research'
  | 'sop'
  | 'technical'
  | 'marketing'
  | 'sales'
  | 'finance'
  | 'self_improvement'
  | 'report';

export interface ShirvexAgent {
  id: ShirvexAgentId;
  name: string;
  title: string;
  department: string;
  mission: string;
  responsibilities: string[];
  autonomousScope: string[];
  modelProfile: string;
  status: ShirvexAgentStatus;
  tasksCompleted: number;
  tasksFailed: number;
  maxRetries: number;
  lastSummary: string;
  systemPrompt: string;
  updatedAt: string;
}

export interface OrchestrationStep {
  stepNumber: number;
  title: string;
  agentId: ShirvexAgentId | 'founder';
  status: 'pending' | 'completed' | 'blocked';
  summary: string;
  timestamp: string;
}

export interface ShirvexProject {
  id: string;
  title: string;
  objective: string;
  status: ProjectStatus;
  leadAgentId: ShirvexAgentId;
  targetOutcome: string;
  executiveSummary: string;
  workflowSteps: OrchestrationStep[];
  createdAt: string;
  updatedAt: string;
}

export interface ShirvexTask {
  id: string;
  projectId: string;
  title: string;
  description: string;
  assignedAgentId: ShirvexAgentId;
  reviewerAgentId: ShirvexAgentId;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  retryCount: number;
  maxRetries: number;
  deliverable: string;
  qaNotes: string;
  lastError: string;
  requiresApproval: boolean;
  approvalCategory?: ApprovalCategory;
  createdAt: string;
  updatedAt: string;
}

export interface AgentMessage {
  id: string;
  fromId: ShirvexAgentId | 'founder';
  fromName: string;
  toId: ShirvexAgentId | 'founder' | 'all';
  toName: string;
  kind: MessageKind;
  projectId?: string;
  content: string;
  createdAt: string;
}

export interface ApprovalRequest {
  id: string;
  title: string;
  description: string;
  category: ApprovalCategory;
  risk: ApprovalRisk;
  requestedByAgentId: ShirvexAgentId;
  relatedTaskId?: string;
  relatedProjectId?: string;
  estimatedCost: number;
  status: ApprovalStatus;
  founderNote: string;
  createdAt: string;
  decidedAt?: string;
}

export interface BusinessOpportunity {
  id: string;
  title: string;
  market: string;
  problemStatement: string;
  evidence: string;
  recommendedModel: string;
  confidence: 'low' | 'medium' | 'high';
  estimatedPotential: string;
  status: OpportunityStatus;
  discoveredBy: ShirvexAgentId;
  createdAt: string;
}

export interface SalesLead {
  id: string;
  companyName: string;
  contactName: string;
  industry: string;
  needSummary: string;
  estimatedDealValue: number;
  stage: LeadStage;
  pitchDraft: string;
  emailDraft: string;
  notes: string;
  ownerAgentId: ShirvexAgentId;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceEntry {
  id: string;
  type: FinanceEntryType;
  category: string;
  source: string;
  amount: number;
  description: string;
  recordedDate: string;
  relatedLeadId?: string;
  createdAt: string;
}

export interface MemoryEntry {
  id: string;
  title: string;
  category: MemoryCategory;
  content: string;
  tags: string[];
  authorAgentId: ShirvexAgentId | 'founder';
  createdAt: string;
}

export interface CompanyReport {
  id: string;
  type: 'daily_morning' | 'daily_daytime' | 'daily_evening' | 'executive' | 'weekly' | 'self_improvement';
  title: string;
  summary: string;
  highlights: string[];
  risksAndBlockers: string[];
  recommendations: string[];
  metricsSnapshot: {
    revenue: number;
    expenses: number;
    tasksCompleted: number;
    tasksPending: number;
    approvalsPending: number;
  };
  createdAt: string;
}

export interface ExecutionLogEntry {
  id: string;
  agentId: ShirvexAgentId | 'orchestrator' | 'founder';
  action: string;
  status: 'info' | 'success' | 'warning' | 'error';
  detail: string;
  timestamp: string;
}

export interface ShirvexSettings {
  companyName: string;
  founderName: string;
  missionStatement: string;
  dailyRevenueTarget: number;
  monthlyBudgetLimit: number;
  webhookUrl: string;
  scheduleEnabled: {
    morning: boolean;
    daytime: boolean;
    evening: boolean;
  };
  scheduleTimes?: {
    morning: string;
    daytime: string;
    evening: string;
  };
  lastAutoRunDates?: {
    morning?: string;
    daytime?: string;
    evening?: string;
  };
}

export interface ShirvexCompanyState {
  ownerId: string;
  settings: ShirvexSettings;
  agents: ShirvexAgent[];
  projects: ShirvexProject[];
  tasks: ShirvexTask[];
  messages: AgentMessage[];
  approvals: ApprovalRequest[];
  opportunities: BusinessOpportunity[];
  leads: SalesLead[];
  finances: FinanceEntry[];
  memory: MemoryEntry[];
  reports: CompanyReport[];
  logs: ExecutionLogEntry[];
  updatedAt: string;
}
