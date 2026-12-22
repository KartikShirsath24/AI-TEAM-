import type {
  AgentProfile,
  CampaignPlatform,
  ContentCampaign,
  CrmLead,
  RevenueCategory,
  RevenueEntry,
} from '../types';

export const BLUEPRINT_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  companyNameMax: 120,
  contactNameMax: 100,
  industryMax: 80,
  serviceTypeMax: 120,
  outreachDraftMax: 2500,
  notesMax: 1000,
  creatorNameMax: 100,
  campaignTitleMax: 140,
  hookScriptMax: 2500,
  messageContentMax: 2000,
  webhookUrlMax: 500,
} as const;

export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatCompactNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1)}M`;
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(1)}K`;
  return String(Math.round(safe));
}

export function calculateCampaignPayout(views: number, cpmRate: number): number {
  const safeViews = Math.max(0, Number.isFinite(views) ? Math.floor(views) : 0);
  const safeCpm = Math.max(0, Number.isFinite(cpmRate) ? cpmRate : 0);
  return Math.round(((safeViews / 1000) * safeCpm) * 100) / 100;
}

export interface DailyRevenueProgress {
  todayTotal: number;
  target: number;
  percent: number;
  remaining: number;
  onTrack: boolean;
  todayCount: number;
  allTimeTotal: number;
}

export function calculateDailyRevenueProgress(
  entries: RevenueEntry[],
  target: number,
  dateStr: string = getTodayDateString(),
): DailyRevenueProgress {
  const safeTarget = Math.max(1, Number.isFinite(target) ? target : 100);
  let todayTotal = 0;
  let todayCount = 0;
  let allTimeTotal = 0;

  for (const entry of entries) {
    const amt = Number.isFinite(entry.amount) ? entry.amount : 0;
    allTimeTotal += amt;
    if (entry.recordedDate === dateStr) {
      todayTotal += amt;
      todayCount += 1;
    }
  }

  todayTotal = Math.round(todayTotal * 100) / 100;
  allTimeTotal = Math.round(allTimeTotal * 100) / 100;
  const percent = Math.min(100, Math.round((todayTotal / safeTarget) * 100));
  const remaining = Math.max(0, Math.round((safeTarget - todayTotal) * 100) / 100);

  return {
    todayTotal,
    target: safeTarget,
    percent,
    remaining,
    onTrack: todayTotal >= safeTarget,
    todayCount,
    allTimeTotal,
  };
}

export interface PipelineSummary {
  totalOpenValue: number;
  wonValue: number;
  activeCount: number;
  wonCount: number;
  negotiatingCount: number;
  lostCount: number;
  winRate: number;
}

export function calculatePipelineSummary(leads: CrmLead[]): PipelineSummary {
  let totalOpenValue = 0;
  let wonValue = 0;
  let activeCount = 0;
  let wonCount = 0;
  let negotiatingCount = 0;
  let lostCount = 0;

  for (const lead of leads) {
    const val = Number.isFinite(lead.dealValue) ? lead.dealValue : 0;
    if (lead.stage === 'won') {
      wonCount += 1;
      wonValue += val;
    } else if (lead.stage === 'lost') {
      lostCount += 1;
    } else {
      activeCount += 1;
      totalOpenValue += val;
      if (lead.stage === 'negotiating') {
        negotiatingCount += 1;
      }
    }
  }

  const closedTotal = wonCount + lostCount;
  const winRate = closedTotal > 0 ? Math.round((wonCount / closedTotal) * 100) : 0;

  return {
    totalOpenValue: Math.round(totalOpenValue * 100) / 100,
    wonValue: Math.round(wonValue * 100) / 100,
    activeCount,
    wonCount,
    negotiatingCount,
    lostCount,
    winRate,
  };
}

export function getRevenueByDay(
  entries: RevenueEntry[],
  daysCount: number = 7,
  referenceDate: Date = new Date(),
): Array<{ date: string; label: string; amount: number }> {
  const buckets = new Map<string, number>();
  const ordered: Array<{ date: string; label: string }> = [];

  for (let i = daysCount - 1; i >= 0; i -= 1) {
    const d = new Date(referenceDate);
    d.setDate(d.getDate() - i);
    const key = getTodayDateString(d);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    ordered.push({ date: key, label });
    buckets.set(key, 0);
  }

  for (const entry of entries) {
    if (buckets.has(entry.recordedDate)) {
      buckets.set(
        entry.recordedDate,
        Math.round(((buckets.get(entry.recordedDate) ?? 0) + entry.amount) * 100) / 100,
      );
    }
  }

  return ordered.map((item) => ({
    date: item.date,
    label: item.label,
    amount: buckets.get(item.date) ?? 0,
  }));
}

export function getRevenueByCategory(
  entries: RevenueEntry[],
): Array<{ category: RevenueCategory; amount: number; share: number }> {
  const totals = new Map<RevenueCategory, number>();
  let grandTotal = 0;

  for (const entry of entries) {
    const amt = Number.isFinite(entry.amount) ? entry.amount : 0;
    grandTotal += amt;
    totals.set(entry.category, (totals.get(entry.category) ?? 0) + amt);
  }

  return Array.from(totals.entries())
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount * 100) / 100,
      share: grandTotal > 0 ? Math.round((amount / grandTotal) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export interface LeadDraftInput {
  companyName: string;
  contactName: string;
  industry: string;
  serviceType: string;
  dealValue: number;
  notes?: string;
}

export function validateLeadInput(input: LeadDraftInput): string | null {
  if (!input.companyName.trim()) return 'Company name is required.';
  if (input.companyName.trim().length > BLUEPRINT_LIMITS.companyNameMax) {
    return `Company name must be ${BLUEPRINT_LIMITS.companyNameMax} characters or fewer.`;
  }
  if (!input.contactName.trim()) return 'Contact name is required.';
  if (input.contactName.trim().length > BLUEPRINT_LIMITS.contactNameMax) {
    return `Contact name must be ${BLUEPRINT_LIMITS.contactNameMax} characters or fewer.`;
  }
  if (!input.industry.trim()) return 'Industry is required.';
  if (!input.serviceType.trim()) return 'Service type is required.';
  if (!Number.isFinite(input.dealValue) || input.dealValue < 0 || input.dealValue > 10_000_000) {
    return 'Deal value must be a valid number between $0 and $10,000,000.';
  }
  if (input.notes && input.notes.length > BLUEPRINT_LIMITS.notesMax) {
    return `Notes must be ${BLUEPRINT_LIMITS.notesMax} characters or fewer.`;
  }
  return null;
}

export interface CampaignDraftInput {
  creatorName: string;
  platform: CampaignPlatform;
  title: string;
  cpmRate: number;
  views: number;
}

export function validateCampaignInput(input: CampaignDraftInput): string | null {
  if (!input.creatorName.trim()) return 'Creator name is required.';
  if (input.creatorName.trim().length > BLUEPRINT_LIMITS.creatorNameMax) {
    return `Creator name must be ${BLUEPRINT_LIMITS.creatorNameMax} characters or fewer.`;
  }
  if (!input.title.trim()) return 'Campaign title is required.';
  if (input.title.trim().length > BLUEPRINT_LIMITS.campaignTitleMax) {
    return `Campaign title must be ${BLUEPRINT_LIMITS.campaignTitleMax} characters or fewer.`;
  }
  if (!Number.isFinite(input.cpmRate) || input.cpmRate < 0 || input.cpmRate > 500) {
    return 'CPM rate must be between $0 and $500.';
  }
  if (!Number.isInteger(input.views) || input.views < 0 || input.views > 1_000_000_000) {
    return 'Views must be a whole number of 0 or greater.';
  }
  return null;
}

export function isValidWebhookUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  if (trimmed.length > BLUEPRINT_LIMITS.webhookUrlMax) return false;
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
      host.startsWith('169.254.')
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

export interface BottleneckSummary {
  pausedAgents: AgentProfile[];
  stalledLeads: CrmLead[];
  pendingCampaigns: ContentCampaign[];
  alertsCount: number;
}

export function detectAgentBottlenecks(
  agents: AgentProfile[],
  leads: CrmLead[],
  campaigns: ContentCampaign[],
): BottleneckSummary {
  const pausedAgents = agents.filter((a) => a.status === 'paused');
  const stalledLeads = leads.filter(
    (l) => l.stage === 'negotiating' || (l.stage === 'researched' && !l.outreachDraft.trim()),
  );
  const pendingCampaigns = campaigns.filter(
    (c) => c.status === 'editing' && !c.hookScript.trim(),
  );

  return {
    pausedAgents,
    stalledLeads,
    pendingCampaigns,
    alertsCount: pausedAgents.length + stalledLeads.length + pendingCampaigns.length,
  };
}
