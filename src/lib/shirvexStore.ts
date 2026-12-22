import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { createCleanShirvexState } from '../data/shirvexAgents';
import type { ShirvexCompanyState } from '../types/shirvex';
import { calculateFinancialSummary, calculateTaskMetrics, formatCurrency } from '../utils/shirvexLogic';
import { db, handleFirestoreError, OperationType } from './firebase';

const STORAGE_KEY = 'shirvex_company_v1';

export function loadLocalShirvexState(): ShirvexCompanyState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createCleanShirvexState('founder-local');
    const parsed = JSON.parse(raw) as ShirvexCompanyState;
    if (!parsed || !Array.isArray(parsed.agents) || parsed.agents.length !== 8) {
      return createCleanShirvexState('founder-local');
    }
    return parsed;
  } catch {
    return createCleanShirvexState('founder-local');
  }
}

export function saveLocalShirvexState(state: ShirvexCompanyState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export function resetLocalShirvexState(): ShirvexCompanyState {
  const clean = createCleanShirvexState('founder-local');
  saveLocalShirvexState(clean);
  return clean;
}

export async function loadCloudShirvexState(
  uid: string,
): Promise<ShirvexCompanyState | null> {
  const ref = doc(db, 'shirvex_companies', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as { stateJson?: string };
    if (typeof data.stateJson !== 'string') return null;
    const parsed = JSON.parse(data.stateJson) as ShirvexCompanyState;
    if (!parsed || !Array.isArray(parsed.agents) || parsed.agents.length !== 8) {
      return null;
    }
    return { ...parsed, ownerId: uid };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `shirvex_companies/${uid}`);
  }
}

export async function saveCloudShirvexState(
  uid: string,
  state: ShirvexCompanyState,
): Promise<void> {
  const ref = doc(db, 'shirvex_companies', uid);
  try {
    const payload = { ...state, ownerId: uid, updatedAt: new Date().toISOString() };
    await setDoc(ref, {
      ownerId: uid,
      stateJson: JSON.stringify(payload),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shirvex_companies/${uid}`);
  }
}

export function buildCompanyContextSummary(state: ShirvexCompanyState): string {
  const finance = calculateFinancialSummary(state.finances);
  const taskStats = calculateTaskMetrics(state.tasks);
  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending').length;

  const lines: string[] = [
    `Company: ${state.settings.companyName}`,
    `Mission: ${state.settings.missionStatement}`,
    `Financial Actuals: Revenue ${formatCurrency(finance.totalRevenue)}, Expenses ${formatCurrency(finance.totalExpenses)}, Net Profit ${formatCurrency(finance.netProfit)}, Daily Target ${formatCurrency(state.settings.dailyRevenueTarget)}`,
    `Tasks: ${taskStats.total} total (${taskStats.pending} pending, ${taskStats.inProgress} in progress, ${taskStats.review} review, ${taskStats.completed} completed, ${taskStats.failed} failed, ${taskStats.escalated} escalated)`,
    `Pending Founder Approvals: ${pendingApprovals}`,
    `Active Projects: ${state.projects.length}, Opportunities: ${state.opportunities.length}, CRM Leads: ${state.leads.length}`,
  ];

  const recentProjects = state.projects.slice(0, 3);
  if (recentProjects.length > 0) {
    lines.push(
      `Recent Projects:\n${recentProjects.map((p) => `- ${p.title} (${p.status}): ${p.targetOutcome}`).join('\n')}`,
    );
  }

  const openTasks = state.tasks.filter((t) => t.status !== 'completed').slice(0, 5);
  if (openTasks.length > 0) {
    lines.push(
      `Open Tasks:\n${openTasks.map((t) => `- [${t.assignedAgentId}] ${t.title} (${t.status}, due ${t.dueDate})`).join('\n')}`,
    );
  }

  const recentMemory = state.memory.slice(0, 4);
  if (recentMemory.length > 0) {
    lines.push(
      `Company Memory Highlights:\n${recentMemory.map((m) => `- (${m.category}) ${m.title}: ${m.content.slice(0, 140)}`).join('\n')}`,
    );
  }

  return lines.join('\n');
}
