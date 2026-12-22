export type Department =
  | 'Supervisor'
  | 'Engineering'
  | 'Research'
  | 'Sales'
  | 'Media'
  | 'Design'
  | 'Marketing'
  | 'Operations';

export type AgentStatus = 'active' | 'paused' | 'reviewing';

export type Channel =
  | 'general'
  | 'civil-3d'
  | 'content-rewards'
  | 'sales-ops'
  | 'supervisor';

export type MessageType = 'handoff' | 'directive' | 'audit' | 'alert' | 'result';

export type LeadStage = 'researched' | 'contacted' | 'negotiating' | 'won' | 'lost';

export type CampaignPlatform =
  | 'YouTube Shorts'
  | 'TikTok'
  | 'Instagram Reels'
  | 'X Video'
  | 'Whop Rewards';

export type CampaignStatus =
  | 'researching'
  | 'editing'
  | 'submitted'
  | 'paying'
  | 'completed';

export type RevenueCategory =
  | '3D Civil Modeling'
  | 'Content Rewards'
  | 'Web & Automation'
  | 'Design Retainer'
  | 'Marketing Funnel';

export type AutomationMode = 'manual' | 'assisted' | 'autonomous';

export type EfficiencyRating = 'optimal' | 'attention' | 'critical';

export type NavSection =
  | 'overview'
  | 'comms'
  | 'agents'
  | 'crm'
  | 'content'
  | 'integrations';

export interface WorkspaceProfile {
  id: string;
  ownerId: string;
  companyName: string;
  dailyRevenueTarget: number;
  automationMode: AutomationMode;
  webhookUrl: string;
  seeded: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AgentProfile {
  id: string;
  ownerId: string;
  name: string;
  role: string;
  department: Department;
  specialty: string;
  status: AgentStatus;
  modelProfile: string;
  efficiencyNote: string;
  tasksCompleted: number;
  revenueAttributed: number;
  systemPrompt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SwarmMessage {
  id: string;
  ownerId: string;
  fromAgentId: string;
  fromAgentName: string;
  toAgentId: string;
  toAgentName: string;
  channel: Channel;
  content: string;
  messageType: MessageType;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface CrmLead {
  id: string;
  ownerId: string;
  companyName: string;
  contactName: string;
  industry: string;
  serviceType: string;
  dealValue: number;
  stage: LeadStage;
  assignedAgentId: string;
  outreachDraft: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContentCampaign {
  id: string;
  ownerId: string;
  creatorName: string;
  platform: CampaignPlatform;
  title: string;
  cpmRate: number;
  views: number;
  estimatedPayout: number;
  status: CampaignStatus;
  hookScript: string;
  assignedAgentId: string;
  createdAt: string;
  updatedAt: string;
}

export interface RevenueEntry {
  id: string;
  ownerId: string;
  source: string;
  category: RevenueCategory;
  amount: number;
  description: string;
  relatedId: string;
  recordedDate: string;
  createdAt: string;
}

export interface SupervisorAudit {
  id: string;
  ownerId: string;
  summary: string;
  efficiencyRating: EfficiencyRating;
  alertsCount: number;
  recommendations: string;
  dailyRevenueSnapshot: number;
  targetSnapshot: number;
  createdAt: string;
}

export interface SwarmState {
  workspace: WorkspaceProfile;
  agents: AgentProfile[];
  messages: SwarmMessage[];
  leads: CrmLead[];
  campaigns: ContentCampaign[];
  revenue: RevenueEntry[];
  audits: SupervisorAudit[];
}
