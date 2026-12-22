import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Clock,
  MessageSquare,
  Play,
  ShieldAlert,
  Sun,
  Sunset,
  Sunrise,
} from 'lucide-react';
import type {
  RoutinePhase,
  ShirvexAgentId,
  ShirvexCompanyState,
  ShirvexNavSection,
} from '../../types/shirvex';
import {
  calculateFinancialSummary,
  calculateTaskMetrics,
  formatCurrency,
  formatShortTimestamp,
} from '../../utils/shirvexLogic';

interface OverviewViewProps {
  state: ShirvexCompanyState;
  orchestrating: boolean;
  runningRoutine: RoutinePhase | null;
  onRunObjective: (objective: string) => Promise<void>;
  onRunRoutine: (phase: RoutinePhase) => Promise<void>;
  onNavigate: (section: ShirvexNavSection) => void;
  onOpenAgentChat: (agentId: ShirvexAgentId) => void;
}

const HQ_IMAGE = '/src/assets/images/shirvex_hq_command_1797868836172.jpg';

const STATUS_DOT: Record<string, string> = {
  idle: 'bg-slate-400',
  working: 'bg-blue-700',
  reviewing: 'bg-amber-600',
  paused: 'bg-slate-300',
  error: 'bg-red-600',
};

export function OverviewView({
  state,
  orchestrating,
  runningRoutine,
  onRunObjective,
  onRunRoutine,
  onNavigate,
  onOpenAgentChat,
}: OverviewViewProps) {
  const [objective, setObjective] = useState('');

  const finance = calculateFinancialSummary(state.finances);
  const tasks = calculateTaskMetrics(state.tasks);
  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending');
  const latestProject = state.projects[0];
  const latestReport = state.reports[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!objective.trim() || orchestrating) return;
    await onRunObjective(objective.trim());
    setObjective('');
  };

  return (
    <div className="space-y-6">
      {/* Executive Objective Launcher */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-8 p-6 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500">
                Central Multi-Agent Orchestrator · 8 Independent AI Employees
              </div>
              <h2 className="mt-1.5 text-xl font-semibold text-slate-900 tracking-tight">
                Give your AI CEO an objective
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 max-w-2xl">
                SHIRVEX runs a coordinated 11-step company workflow: CEO analyzes your
                goal, Researcher validates opportunities, Strategist plans pricing and
                roadmap, CTO/Marketing/Sales/CFO execute drafts, COO tracks tasks and QA,
                and restricted actions wait in your Approvals queue.
              </p>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 flex flex-col sm:flex-row gap-3">
              <label htmlFor="shirvex-objective-input" className="sr-only">
                Founder business objective
              </label>
              <input
                id="shirvex-objective-input"
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Describe an objective for your AI CEO to execute..."
                className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={orchestrating || !objective.trim()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                <span>{orchestrating ? 'Running 11 steps...' : 'Launch Objective'}</span>
              </button>
            </form>
          </div>
          <div className="hidden lg:block lg:col-span-4 bg-slate-900 relative min-h-[190px]">
            <img
              src={HQ_IMAGE}
              alt="SHIRVEX executive command room"
              className="w-full h-full object-cover opacity-90"
            />
          </div>
        </div>
      </section>

      {/* Executive KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Revenue (Actual)</div>
          <div className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(finance.totalRevenue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Target {formatCurrency(state.settings.dailyRevenueTarget)}/day
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Expenses (Actual)</div>
          <div className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(finance.totalExpenses)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Budget {formatCurrency(state.settings.monthlyBudgetLimit)}/mo
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Net Profit</div>
          <div className={`mt-1.5 text-xl font-semibold font-mono tabular-nums ${finance.netProfit < 0 ? 'text-red-700' : 'text-slate-900'}`}>
            {formatCurrency(finance.netProfit)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {finance.marginPercent}% margin
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Tasks</div>
          <div className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {tasks.completed}/{tasks.total}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {tasks.pending + tasks.inProgress} open · {tasks.escalated} escalated
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('approvals')}
          className="text-left bg-white border border-slate-200 rounded-lg p-4 hover:border-slate-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Approvals Pending</div>
          <div className={`mt-1.5 text-xl font-semibold font-mono tabular-nums ${pendingApprovals.length > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
            {pendingApprovals.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {pendingApprovals.length > 0 ? 'Founder review needed' : 'All policies clear'}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="text-left bg-white border border-slate-200 rounded-lg p-4 hover:border-slate-300 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Opportunities</div>
          <div className="mt-1.5 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {state.opportunities.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {state.leads.length} CRM leads
          </div>
        </button>
      </section>

      {/* 8 AI Employees Live Status Grid */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              8 Specialized AI Employees
            </h2>
            <p className="text-xs text-slate-500">
              Click any executive to open a direct conversation with shared company memory.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('workforce')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            <span>Manage workforce</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {state.agents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              onClick={() => onOpenAgentChat(agent.id)}
              className="text-left border border-slate-200 rounded-md p-3.5 hover:border-blue-600 hover:bg-slate-50/70 transition-colors flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 truncate">
                    {agent.name}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 capitalize shrink-0">
                    <span className={`w-2 h-2 rounded-full ${STATUS_DOT[agent.status] ?? 'bg-slate-400'}`} />
                    {agent.status}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5 truncate">
                  {agent.title}
                </div>
                <p className="mt-2 text-xs text-slate-600 line-clamp-2">
                  {agent.lastSummary}
                </p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-mono tabular-nums">
                  {agent.tasksCompleted} done · {agent.tasksFailed} failed
                </span>
                <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                  <MessageSquare className="w-3 h-3" />
                  Chat
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Daily Routine + Latest Report + Pending Approvals */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Daily Company Routine
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Run structured Morning planning, Daytime execution checks, or Evening
              financial and completion reporting across the company.
            </p>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                disabled={runningRoutine !== null}
                onClick={() => void onRunRoutine('morning')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 border border-slate-200 rounded-md hover:border-blue-600 hover:bg-slate-50 disabled:opacity-60 transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-900">
                  <Sunrise className="w-4 h-4 text-amber-600" />
                  Morning Brief &amp; Assignments
                </span>
                <span className="text-[11px] text-blue-700 font-medium">
                  {runningRoutine === 'morning' ? 'Running...' : 'Run'}
                </span>
              </button>
              <button
                type="button"
                disabled={runningRoutine !== null}
                onClick={() => void onRunRoutine('daytime')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 border border-slate-200 rounded-md hover:border-blue-600 hover:bg-slate-50 disabled:opacity-60 transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-900">
                  <Sun className="w-4 h-4 text-blue-600" />
                  Daytime Progress &amp; QA Check
                </span>
                <span className="text-[11px] text-blue-700 font-medium">
                  {runningRoutine === 'daytime' ? 'Running...' : 'Run'}
                </span>
              </button>
              <button
                type="button"
                disabled={runningRoutine !== null}
                onClick={() => void onRunRoutine('evening')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 border border-slate-200 rounded-md hover:border-blue-600 hover:bg-slate-50 disabled:opacity-60 transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-900">
                  <Sunset className="w-4 h-4 text-slate-700" />
                  Evening Finance &amp; Founder Report
                </span>
                <span className="text-[11px] text-blue-700 font-medium">
                  {runningRoutine === 'evening' ? 'Running...' : 'Run'}
                </span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('memory')}
            className="mt-4 pt-3 border-t border-slate-100 text-xs font-medium text-blue-700 hover:text-blue-800 text-left"
          >
            View all reports &amp; company memory ({state.reports.length} reports)
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Latest Executive Report
            </h3>
            {latestReport ? (
              <div className="mt-3 space-y-2.5">
                <div className="text-xs text-slate-500">
                  {latestReport.title} · {formatShortTimestamp(latestReport.createdAt)}
                </div>
                <p className="text-xs leading-relaxed text-slate-700">
                  {latestReport.summary}
                </p>
                {latestReport.highlights.length > 0 && (
                  <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                    {latestReport.highlights.slice(0, 3).map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-slate-500">
                No executive reports generated yet. Launch your first objective above or run
                a Daily Routine to receive structured reports from the CEO, CFO, and COO.
              </p>
            )}
          </div>
          {latestProject && (
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="mt-4 pt-3 border-t border-slate-100 text-xs font-medium text-blue-700 hover:text-blue-800 text-left truncate"
            >
              Active project: {latestProject.title}
            </button>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Founder Approval Queue
              </h3>
            </div>
            {pendingApprovals.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-slate-500">
                No restricted actions awaiting approval. Spending, contracts, external
                commitments, data deletion, and production changes are always held here
                for your explicit decision.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {pendingApprovals.slice(0, 3).map((req) => (
                  <div key={req.id} className="py-2.5 first:pt-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-900 truncate">
                        {req.title}
                      </span>
                      <span className="text-amber-700 font-medium capitalize shrink-0">
                        {req.risk}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                      {req.description}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('approvals')}
            className="mt-4 pt-3 border-t border-slate-100 text-xs font-medium text-blue-700 hover:text-blue-800 text-left"
          >
            Open Approvals &amp; Governance ({pendingApprovals.length} pending)
          </button>
        </div>
      </section>
    </div>
  );
}
