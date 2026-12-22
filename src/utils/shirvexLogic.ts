import type {
  ApprovalCategory,
  ApprovalRequest,
  ApprovalStatus,
  FinanceEntry,
  MemoryCategory,
  MemoryEntry,
  ShirvexTask,
} from '../types/shirvex';

export interface PolicyRule {
  category: ApprovalCategory | 'autonomous';
  label: string;
  requiresApproval: boolean;
  description: string;
}

export const IMMUTABLE_GOVERNANCE_RULES: PolicyRule[] = [
  {
    category: 'autonomous',
    label: 'Autonomous Work (No Approval Needed)',
    requiresApproval: false,
    description:
      'Agents may independently research, plan, analyze, write, draft code, test, prepare proposals, organize internal tasks, and run reversible internal workflows.',
  },
  {
    category: 'spending',
    label: 'Spending Company Money',
    requiresApproval: true,
    description: 'Any budget allocation, ad spend, tool subscription, or vendor expenditure.',
  },
  {
    category: 'payment',
    label: 'Making Payments',
    requiresApproval: true,
    description: 'Executing payouts, invoices, bank transfers, or reimbursements.',
  },
  {
    category: 'contract',
    label: 'Signing Contracts',
    requiresApproval: true,
    description: 'Entering agreements, MSAs, NDAs, or partner terms.',
  },
  {
    category: 'legal_comm',
    label: 'Legally Binding Communications',
    requiresApproval: true,
    description: 'Sending formal notices, legal letters, or compliance declarations.',
  },
  {
    category: 'announcement',
    label: 'Sensitive Public Announcements',
    requiresApproval: true,
    description: 'Press releases, pricing changes, public statements, or major social posts.',
  },
  {
    category: 'data_deletion',
    label: 'Deleting Important Company Data',
    requiresApproval: true,
    description: 'Permanent deletion of customer records, repositories, financials, or backups.',
  },
  {
    category: 'account_access',
    label: 'New Accounts & Permissions',
    requiresApproval: true,
    description: 'Granting OAuth/API scopes, creating external accounts, or modifying security rules.',
  },
  {
    category: 'customer_commitment',
    label: 'Customer Commitments',
    requiresApproval: true,
    description: 'Promising delivery dates, discounts, SLAs, or custom feature guarantees.',
  },
  {
    category: 'production_deploy',
    label: 'High-Risk Production Deployments',
    requiresApproval: true,
    description: 'Database migrations, security changes, or major live customer releases.',
  },
];

export interface IntegrationAdapter {
  id: string;
  name: string;
  category: string;
  description: string;
  status: 'configurable' | 'connected_local';
  note: string;
}

export const INTEGRATION_ADAPTERS: IntegrationAdapter[] = [
  {
    id: 'llm-gemini',
    name: 'Gemini AI Orchestrator',
    category: 'AI Models',
    description: 'Server-side structured multi-agent orchestration via @google/genai.',
    status: 'connected_local',
    note: 'Active via server-side environment secret (no client key exposure).',
  },
  {
    id: 'firebase-cloud',
    name: 'Cloud Persistence & Auth',
    category: 'Database & RBAC',
    description: 'Owner-isolated storage with Google authentication and strict rules.',
    status: 'connected_local',
    note: 'Configured for SHIRVEX cloud sync with local preview fallback.',
  },
  {
    id: 'email',
    name: 'Email Adapter',
    category: 'Communication',
    description: 'Outreach and executive briefing delivery (requires founder approval for binding sends).',
    status: 'configurable',
    note: 'Connect via HTTPS webhook or future SMTP/Workspace OAuth adapter.',
  },
  {
    id: 'github',
    name: 'GitHub Repository Adapter',
    category: 'Engineering',
    description: 'Sync CTO pull requests, specs, and automated test results.',
    status: 'configurable',
    note: 'Not connected yet — requires founder permission grant.',
  },
  {
    id: 'crm-external',
    name: 'External CRM Connector',
    category: 'Sales',
    description: 'Bi-directional prospect sync with HubSpot, Pipedrive, or Salesforce.',
    status: 'configurable',
    note: 'Built-in CRM active; external webhook sync available in settings.',
  },
  {
    id: 'project-mgmt',
    name: 'Project Management (Linear / Jira)',
    category: 'Operations',
    description: 'Mirror COO tasks, milestones, and escalation tickets.',
    status: 'configurable',
    note: 'Built-in shared task board active; external adapter pending setup.',
  },
  {
    id: 'cloud-storage',
    name: 'Cloud Storage',
    category: 'Knowledge Base',
    description: 'Archive generated reports, proposals, and SOP artifacts.',
    status: 'configurable',
    note: 'Built-in searchable memory active; export CSV reports anytime.',
  },
  {
    id: 'web-research',
    name: 'Web Research Tools',
    category: 'Research',
    description: 'Structured market and competitor intelligence pipelines.',
    status: 'configurable',
    note: 'Attach search APIs externally before relying on live pricing citations.',
  },
  {
    id: 'analytics',
    name: 'Analytics & Telemetry',
    category: 'Marketing & Finance',
    description: 'Ingest real website traffic, ad conversion, and funnel stats.',
    status: 'configurable',
    note: 'Connect GA4/Mixpanel webhook to feed Marketing and CFO audits.',
  },
];

const APPROVAL_REQUIRED_CATEGORIES: ReadonlySet<ApprovalCategory> = new Set([
  'spending',
  'payment',
  'contract',
  'legal_comm',
  'announcement',
  'data_deletion',
  'account_access',
  'customer_commitment',
  'production_deploy',
]);

export function requiresFounderApproval(
  category: ApprovalCategory | null | undefined,
  costAmount: number = 0,
): boolean {
  if (Number.isFinite(costAmount) && costAmount > 0) {
    return true;
  }
  if (!category) return false;
  return APPROVAL_REQUIRED_CATEGORIES.has(category);
}

export function canRetryTask(task: Pick<ShirvexTask, 'status' | 'retryCount' | 'maxRetries'>): boolean {
  return task.status === 'failed' && task.retryCount < task.maxRetries;
}

export interface FinancialSummary {
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  marginPercent: number;
  todayRevenue: number;
  todayExpenses: number;
}

export function getTodayIsoDate(ref: Date = new Date()): string {
  const year = ref.getFullYear();
  const month = String(ref.getMonth() + 1).padStart(2, '0');
  const day = String(ref.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calculateFinancialSummary(
  entries: FinanceEntry[],
  referenceDate: Date = new Date(),
): FinancialSummary {
  const today = getTodayIsoDate(referenceDate);
  let totalRevenue = 0;
  let totalExpenses = 0;
  let todayRevenue = 0;
  let todayExpenses = 0;

  for (const entry of entries) {
    const amt = Number.isFinite(entry.amount) && entry.amount > 0 ? entry.amount : 0;
    if (entry.type === 'revenue') {
      totalRevenue += amt;
      if (entry.recordedDate === today) todayRevenue += amt;
    } else {
      totalExpenses += amt;
      if (entry.recordedDate === today) todayExpenses += amt;
    }
  }

  const netProfit = Math.round((totalRevenue - totalExpenses) * 100) / 100;
  const marginPercent =
    totalRevenue > 0 ? Math.round(((totalRevenue - totalExpenses) / totalRevenue) * 1000) / 10 : 0;

  return {
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    totalExpenses: Math.round(totalExpenses * 100) / 100,
    netProfit,
    marginPercent,
    todayRevenue: Math.round(todayRevenue * 100) / 100,
    todayExpenses: Math.round(todayExpenses * 100) / 100,
  };
}

export interface TaskMetrics {
  total: number;
  pending: number;
  inProgress: number;
  review: number;
  completed: number;
  failed: number;
  escalated: number;
  completionRate: number;
}

export function calculateTaskMetrics(tasks: ShirvexTask[]): TaskMetrics {
  const counts: TaskMetrics = {
    total: tasks.length,
    pending: 0,
    inProgress: 0,
    review: 0,
    completed: 0,
    failed: 0,
    escalated: 0,
    completionRate: 0,
  };

  for (const task of tasks) {
    if (task.status === 'pending') counts.pending += 1;
    else if (task.status === 'in_progress') counts.inProgress += 1;
    else if (task.status === 'review') counts.review += 1;
    else if (task.status === 'completed') counts.completed += 1;
    else if (task.status === 'failed') counts.failed += 1;
    else if (task.status === 'escalated') counts.escalated += 1;
  }

  counts.completionRate =
    counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0;
  return counts;
}

export function validateApprovalDecision(
  request: ApprovalRequest,
  decision: Exclude<ApprovalStatus, 'pending'>,
): { valid: boolean; error?: string } {
  if (request.status !== 'pending') {
    return {
      valid: false,
      error: `Request is already ${request.status} and cannot be modified.`,
    };
  }
  if (decision !== 'approved' && decision !== 'rejected') {
    return { valid: false, error: 'Decision must be approved or rejected.' };
  }
  return { valid: true };
}

export function searchCompanyMemory(
  entries: MemoryEntry[],
  query: string,
  category: MemoryCategory | 'all' = 'all',
): MemoryEntry[] {
  const normalizedQuery = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (category !== 'all' && entry.category !== category) return false;
    if (!normalizedQuery) return true;
    const haystack = [
      entry.title,
      entry.content,
      entry.category,
      ...entry.tags,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasCents = Math.abs(safe % 1) > 0.004;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(safe);
}

export function formatShortTimestamp(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function isValidWebhookUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  if (trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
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

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const head = headers.map(escapeCsvCell).join(',');
  const body = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [head, ...body].join('\n');
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
