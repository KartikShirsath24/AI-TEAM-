import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Bell, Pause, Play, RefreshCw, ShieldCheck } from 'lucide-react';
import type { NavSection, SwarmState } from '../types';
import {
  calculateDailyRevenueProgress,
  calculatePipelineSummary,
  detectAgentBottlenecks,
  formatCurrency,
  getRevenueByCategory,
  getRevenueByDay,
} from '../utils/metrics';
import { RevenueChart } from './RevenueChart';

interface OverviewViewProps {
  state: SwarmState;
  onNavigate: (section: NavSection) => void;
  onStartWorking: (focus: string) => Promise<void>;
  onPauseTeam: () => Promise<void>;
  onRunAudit: () => Promise<void>;
  working: boolean;
  auditing: boolean;
}

const CIVIL_IMAGE = '/src/assets/images/hero_civil_3d_model_1797867455784.jpg';

export function OverviewView({
  state,
  onNavigate,
  onStartWorking,
  onPauseTeam,
  onRunAudit,
  working,
  auditing,
}: OverviewViewProps) {
  const [focus, setFocus] = useState('');

  const progress = calculateDailyRevenueProgress(
    state.revenue,
    state.workspace.dailyRevenueTarget,
  );
  const pipeline = calculatePipelineSummary(state.leads);
  const dailySeries = getRevenueByDay(state.revenue, 7);
  const categories = getRevenueByCategory(state.revenue);
  const bottlenecks = detectAgentBottlenecks(
    state.agents,
    state.leads,
    state.campaigns,
  );
  const latestAudit = state.audits[0];
  const activeAgents = state.agents.filter((a) => a.status === 'active').length;
  const totalViews = state.campaigns.reduce((acc, c) => acc + c.views, 0);
  const totalClipPayout = state.campaigns.reduce(
    (acc, c) => acc + c.estimatedPayout,
    0,
  );
  const teamReports = state.messages.filter(
    (m) => m.messageType === 'audit' || m.messageType === 'alert' || m.messageType === 'result',
  );

  const handleLaunch = async (e: FormEvent) => {
    e.preventDefault();
    await onStartWorking(focus.trim());
  };

  return (
    <div className="space-y-6">
      {/* Start Working Control Panel ($0 -> $100) */}
      <section
        aria-label="Start autonomous team"
        className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="text-xs font-medium text-slate-500">
              {activeAgents > 0
                ? `${activeAgents}/${state.agents.length} agents active · Finding opportunities toward ${formatCurrency(progress.target)}/day`
                : `Standby · Clean start at ${formatCurrency(progress.todayTotal)} / ${formatCurrency(progress.target)}`}
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">
              Command your AWE team to start working
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              No pre-filled data is loaded. Click Start Working to activate all
              9 agents, discover a real 3D civil engineering lead and Content
              Reward clip pool, draft pitches, and report back to you for
              approval before anything is counted as revenue.
            </p>
          </div>
          {activeAgents > 0 && (
            <button
              type="button"
              onClick={() => void onPauseTeam()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause Team</span>
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => void handleLaunch(e)}
          className="mt-4 flex flex-col sm:flex-row gap-3"
        >
          <label htmlFor="work-focus-input" className="sr-only">
            Optional work focus directive
          </label>
          <input
            id="work-focus-input"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Optional focus (e.g., 3D bridge BIM leads and Whop Rewards clips)..."
            className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />
          <button
            type="submit"
            disabled={working}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4" />
            <span>{working ? 'Finding work...' : 'Start Working'}</span>
          </button>
        </form>
      </section>

      {/* Top 4 KPI Strip */}
      <section
        aria-label="Key performance metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">
            Today&apos;s Revenue
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatCurrency(progress.todayTotal)}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              / {formatCurrency(progress.target)}
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full bg-slate-100 rounded-sm overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                progress.onTrack ? 'bg-emerald-700' : 'bg-blue-700'
              }`}
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="mt-2 text-xs text-slate-600">
            {progress.onTrack
              ? 'Daily goal met'
              : `${formatCurrency(progress.remaining)} remaining today`}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">
            Open CRM Pipeline
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(pipeline.totalOpenValue)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <span>{pipeline.activeCount} active leads</span>
            <span aria-hidden="true">·</span>
            <span>{pipeline.negotiatingCount} negotiating</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">
            Content Rewards Pool
          </div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatCurrency(totalClipPayout)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              {totalViews.toLocaleString()} views
            </span>
            <span aria-hidden="true">·</span>
            <span>{state.campaigns.length} campaigns</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">
            Autonomous Team
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {activeAgents}/{state.agents.length}
            </span>
            <span className="text-xs text-slate-500">agents active</span>
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <span>
              {activeAgents === 0
                ? 'Waiting for start command'
                : bottlenecks.alertsCount === 0
                  ? 'Operating smoothly'
                  : `${bottlenecks.alertsCount} items need review`}
            </span>
          </div>
        </div>
      </section>

      {/* Main Analytics Split: 7-Day Revenue + Sentinel Supervisor */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Revenue vs. Daily Target
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                7-day realized ledger · Total tracked{' '}
                <span className="font-mono tabular-nums text-slate-700">
                  {formatCurrency(progress.allTimeTotal)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('crm')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              <span>Manage pipeline</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-4 flex-1 flex items-center">
            <RevenueChart
              data={dailySeries}
              target={state.workspace.dailyRevenueTarget}
            />
          </div>

          {categories.length > 0 && (
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4">
              {categories.slice(0, 4).map((cat) => (
                <div key={cat.category}>
                  <div className="text-xs text-slate-500 truncate">
                    {cat.category}
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                      {formatCurrency(cat.amount)}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {cat.share}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sentinel Supervisor Panel */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900">
                  Sentinel Oversight
                </h2>
              </div>
              <span className="text-xs font-medium text-slate-600 capitalize">
                {latestAudit ? latestAudit.efficiencyRating : 'standby'}
              </span>
            </div>

            {latestAudit ? (
              <div className="mt-4 space-y-3">
                <p className="text-sm leading-relaxed text-slate-700">
                  {latestAudit.summary}
                </p>
                <div className="pt-3 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-500 mb-1.5">
                    Priority Recommendations
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-line">
                    {latestAudit.recommendations}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-600 leading-relaxed">
                Sentinel monitors every agent once you click Start Working and
                reports newly found opportunities and profitability risks right
                here.
              </p>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {activeAgents === 0 &&
              state.leads.length === 0 &&
              state.campaigns.length === 0 &&
              !latestAudit
                ? 'Standby · 0 flags'
                : `${bottlenecks.alertsCount} open flags`}
            </span>
            <button
              type="button"
              onClick={() => void onRunAudit()}
              disabled={auditing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
              <span>{auditing ? 'Auditing...' : 'Run Audit'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Split: Found Work Notifications + Recent Swarm Handoffs */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="aspect-[16/9] bg-slate-100 relative overflow-hidden">
            <img
              src={CIVIL_IMAGE}
              alt="3D BIM structural cable-stayed bridge model rendering for civil engineering clients"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <div className="p-6 flex-1 flex flex-col justify-between">
            <div>
              <div className="text-xs text-slate-500">
                Primary Vertical · 3D Civil Engineering &amp; Content Rewards
              </div>
              <h3 className="mt-1.5 text-lg font-semibold text-slate-900">
                Opportunity Discovery Queue
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                When your team finishes a work cycle, newly found leads land in
                CRM Pipeline with outreach drafts ready, and video clip pools
                land in Content Rewards with hook scripts ready. You approve
                every closed deal.
              </p>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-slate-600 font-mono tabular-nums">
                {state.leads.length} leads · {state.campaigns.length} campaigns
              </div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('crm')}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                >
                  Open CRM
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('content')}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                >
                  Open Rewards
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-slate-700 shrink-0" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Team Reports &amp; Notifications
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Updates sent to you when agents find work
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('comms')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
            >
              Open room
            </button>
          </div>

          {state.messages.length === 0 ? (
            <div className="mt-8 flex-1 flex flex-col items-center justify-center text-center py-6">
              <p className="text-sm font-medium text-slate-900">
                No updates yet
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                Click Start Working above to activate the team and receive your
                first researched leads and Content Reward campaigns.
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 flex-1">
              {(teamReports.length > 0 ? teamReports : state.messages)
                .slice(0, 5)
                .map((msg) => (
                  <div key={msg.id} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="font-medium text-slate-900 truncate">
                        {msg.fromAgentName}{' '}
                        <span className="font-normal text-slate-400">to</span>{' '}
                        {msg.toAgentName}
                      </div>
                      <span className="text-slate-500 whitespace-nowrap shrink-0">
                        {msg.channel} · {msg.messageType}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 line-clamp-2">
                      {msg.content}
                    </p>
                  </div>
                ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
