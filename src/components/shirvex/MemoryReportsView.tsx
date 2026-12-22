import { useState, type FormEvent } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import type {
  CompanyReport,
  ExecutionLogEntry,
  MemoryCategory,
  MemoryEntry,
} from '../../types/shirvex';
import {
  formatShortTimestamp,
  searchCompanyMemory,
} from '../../utils/shirvexLogic';

interface MemoryReportsViewProps {
  memory: MemoryEntry[];
  reports: CompanyReport[];
  logs: ExecutionLogEntry[];
  reviewingImprovement: boolean;
  onRunSelfImprovement: () => Promise<void>;
  onAddMemory: (draft: {
    title: string;
    category: MemoryCategory;
    content: string;
    tags: string[];
  }) => void;
}

const CATEGORIES: Array<MemoryCategory | 'all'> = [
  'all',
  'strategy',
  'research',
  'sop',
  'technical',
  'marketing',
  'sales',
  'finance',
  'self_improvement',
];

export function MemoryReportsView({
  memory,
  reports,
  logs,
  reviewingImprovement,
  onRunSelfImprovement,
  onAddMemory,
}: MemoryReportsViewProps) {
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<MemoryCategory | 'all'>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('sop');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');

  const filteredMemory = searchCompanyMemory(memory, query, catFilter);

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    onAddMemory({
      title: title.trim(),
      category,
      content: content.trim(),
      tags: tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setTitle('');
    setContent('');
    setTags('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-6">
      {/* Reports & Self-Improvement Review */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Daily &amp; Executive Reports ({reports.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Includes Morning/Day/Evening routines, objective summaries, and self-improvement audits.
            </p>
          </div>
          <button
            type="button"
            disabled={reviewingImprovement}
            onClick={() => void onRunSelfImprovement()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reviewingImprovement ? 'animate-spin' : ''}`} />
            <span>{reviewingImprovement ? 'Analyzing...' : 'Run Self-Improvement Review'}</span>
          </button>
        </div>

        {reports.length === 0 ? (
          <div className="py-10 text-center px-6">
            <p className="text-xs font-medium text-slate-700">No reports generated yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Launch an objective, run a daily routine, or run a self-improvement review.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {reports.map((report) => (
              <div key={report.id} className="p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{report.title}</h3>
                  <span className="text-[11px] text-slate-500 capitalize font-mono tabular-nums">
                    {report.type.replace('_', ' ')} · {formatShortTimestamp(report.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{report.summary}</p>
                {report.recommendations.length > 0 && (
                  <div className="pt-1">
                    <div className="text-[11px] font-medium text-slate-500">Recommendations</div>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5 text-xs text-slate-600">
                      {report.recommendations.map((rec, i) => (
                        <li key={i}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Shared Company Knowledge Base */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Company Knowledge Base &amp; Shared Memory ({memory.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Shared context automatically fed to all 8 AI agents to avoid duplicate work.
            </p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search memory..."
              className="flex-1 sm:w-52 px-3 py-1.5 text-xs border border-slate-300 rounded-md"
            />
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Entry
            </button>
          </div>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-100 flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize whitespace-nowrap ${
                catFilter === cat ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {cat.replace('_', ' ')}
            </button>
          ))}
        </div>

        {showAdd && (
          <form onSubmit={handleAdd} className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Document title"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white capitalize"
              >
                {CATEGORIES.filter((c) => c !== 'all').map((c) => (
                  <option key={c} value={c}>
                    {c.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              required
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Knowledge content, SOP steps, or research findings..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            />
            <div className="flex flex-col sm:flex-row gap-3 justify-between">
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="Tags (comma-separated)"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-3 py-1.5 text-xs text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md"
                >
                  Save to Memory
                </button>
              </div>
            </div>
          </form>
        )}

        {filteredMemory.length === 0 ? (
          <div className="py-10 text-center px-6">
            <p className="text-xs font-medium text-slate-700">No matching knowledge entries</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredMemory.map((item) => (
              <div key={item.id} className="p-4 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-medium text-slate-900">{item.title}</div>
                  <div className="text-[11px] text-slate-500 capitalize font-mono tabular-nums">
                    {item.category.replace('_', ' ')} · {formatShortTimestamp(item.createdAt)}
                  </div>
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                  {item.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Execution History Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">
            System Execution Logs ({logs.length})
          </h3>
        </div>
        {logs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Execution events will appear here as objectives, tasks, approvals, and routines run.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
            {logs.slice(0, 40).map((log) => (
              <div key={log.id} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-medium text-slate-900 capitalize">{log.agentId}</span>{' '}
                  <span className="text-slate-700">{log.action}</span>
                  {log.detail && <span className="text-slate-500"> — {log.detail}</span>}
                </div>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums whitespace-nowrap">
                  {formatShortTimestamp(log.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
