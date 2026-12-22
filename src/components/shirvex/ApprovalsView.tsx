import { useState } from 'react';
import { Check, Lock, ShieldCheck, X } from 'lucide-react';
import type { ApprovalRequest, ShirvexAgent } from '../../types/shirvex';
import {
  formatCurrency,
  formatShortTimestamp,
  IMMUTABLE_GOVERNANCE_RULES,
} from '../../utils/shirvexLogic';

interface ApprovalsViewProps {
  approvals: ApprovalRequest[];
  agents: ShirvexAgent[];
  onDecideApproval: (
    requestId: string,
    decision: 'approved' | 'rejected',
    note: string,
  ) => void;
}

export function ApprovalsView({
  approvals,
  agents,
  onDecideApproval,
}: ApprovalsViewProps) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const agentName = (id: string) => agents.find((a) => a.id === id)?.name ?? id;

  const pending = approvals.filter((a) => a.status === 'pending');
  const resolved = approvals.filter((a) => a.status !== 'pending');

  return (
    <div className="space-y-6">
      {/* Pending Approval Queue */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Founder Approval Requests ({pending.length} pending)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Agents cannot spend money, sign contracts, send binding comms, delete critical
              data, grant access, or deploy high-risk changes without your explicit approval.
            </p>
          </div>
        </div>

        {pending.length === 0 ? (
          <div className="py-12 text-center px-6">
            <ShieldCheck className="w-6 h-6 text-emerald-700 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-900">
              No pending approval requests
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Restricted actions raised by agents during workflows will queue here for decision.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {pending.map((req) => (
              <div key={req.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-medium text-amber-800 capitalize">
                      {req.category.replace('_', ' ')} · {req.risk} risk · requested by {agentName(req.requestedByAgentId)}
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-slate-900">
                      {req.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-3xl">
                      {req.description}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-slate-500">Estimated cost</div>
                    <div className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                      {formatCurrency(req.estimatedCost)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    value={notes[req.id] ?? ''}
                    onChange={(e) =>
                      setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                    }
                    placeholder="Optional founder decision note (recorded in audit log)..."
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onDecideApproval(req.id, 'approved', notes[req.id] ?? '')
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDecideApproval(req.id, 'rejected', notes[req.id] ?? '')
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-red-700 border border-red-300 rounded-md hover:bg-red-50 whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Decision History */}
      {resolved.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Decision Audit History ({resolved.length})
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {resolved.map((req) => (
              <div key={req.id} className="p-4 sm:px-5 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-slate-900">{req.title}</div>
                  <div className="text-slate-500 mt-0.5">
                    {req.category.replace('_', ' ')} · {agentName(req.requestedByAgentId)}
                    {req.founderNote ? ` · Note: "${req.founderNote}"` : ''}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums whitespace-nowrap">
                  <span
                    className={`font-medium capitalize ${
                      req.status === 'approved' ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {req.status}
                  </span>
                  <div className="text-[11px] text-slate-400">
                    {req.decidedAt ? formatShortTimestamp(req.decidedAt) : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Immutable Governance Policy */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-700" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Immutable Autonomous Decision Rules (Read-Only)
            </h3>
            <p className="text-xs text-slate-500">
              Agents are strictly prohibited from modifying security permissions, approval gates, or core operating rules.
            </p>
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {IMMUTABLE_GOVERNANCE_RULES.map((rule) => (
            <div key={rule.category} className="p-4 sm:px-5 grid grid-cols-1 md:grid-cols-12 gap-2 text-xs">
              <div className="md:col-span-4 font-medium text-slate-900">
                {rule.label}
              </div>
              <div className="md:col-span-2 font-medium whitespace-nowrap">
                {rule.requiresApproval ? (
                  <span className="text-amber-800">Founder approval</span>
                ) : (
                  <span className="text-emerald-700">Autonomous allowed</span>
                )}
              </div>
              <div className="md:col-span-6 text-slate-600">
                {rule.description}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
