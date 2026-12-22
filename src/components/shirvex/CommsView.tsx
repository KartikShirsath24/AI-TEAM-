import { useState } from 'react';
import type { AgentMessage, MessageKind } from '../../types/shirvex';
import { formatShortTimestamp } from '../../utils/shirvexLogic';

interface CommsViewProps {
  messages: AgentMessage[];
}

const KINDS: Array<{ value: MessageKind | 'all'; label: string }> = [
  { value: 'all', label: 'All Logs' },
  { value: 'objective', label: 'Objectives' },
  { value: 'handoff', label: 'Handoffs' },
  { value: 'decision', label: 'Decisions' },
  { value: 'review', label: 'QA Reviews' },
  { value: 'escalation', label: 'Escalations' },
  { value: 'report', label: 'Reports' },
  { value: 'founder_chat', label: 'Founder Chat' },
];

export function CommsView({ messages }: CommsViewProps) {
  const [kindFilter, setKindFilter] = useState<MessageKind | 'all'>('all');
  const [search, setSearch] = useState('');

  const filtered = messages.filter((msg) => {
    if (kindFilter !== 'all' && msg.kind !== kindFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      msg.content.toLowerCase().includes(q) ||
      msg.fromName.toLowerCase().includes(q) ||
      msg.toName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Agent-to-Agent Communication Logs
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Full audit trail of handoffs, decisions, peer reviews, escalations, and founder chats.
          </p>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search messages..."
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-full sm:w-60 focus:border-blue-700 focus:outline-none"
        />
      </div>

      <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k.value}
            type="button"
            onClick={() => setKindFilter(k.value)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              kindFilter === k.value
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="py-14 text-center px-6">
          <p className="text-sm font-medium text-slate-900">No communication entries yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Launch an objective, run a daily routine, or chat with any agent to populate the shared log.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {filtered.map((msg) => (
            <div key={msg.id} className="p-4 sm:px-5 hover:bg-slate-50/60">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-medium text-slate-900">
                  {msg.fromName}{' '}
                  <span className="font-normal text-slate-400">to</span>{' '}
                  {msg.toName}
                </div>
                <div className="text-[11px] text-slate-500 capitalize font-mono tabular-nums">
                  {msg.kind.replace('_', ' ')} · {formatShortTimestamp(msg.createdAt)}
                </div>
              </div>
              <p className="mt-1.5 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                {msg.content}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
