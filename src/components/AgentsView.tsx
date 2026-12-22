import { useState, type FormEvent } from 'react';
import { Pause, Play, Sparkles } from 'lucide-react';
import type { AgentProfile, Department } from '../types';
import { formatCurrency } from '../utils/metrics';

interface AgentsViewProps {
  agents: AgentProfile[];
  onToggleStatus: (agent: AgentProfile) => Promise<void>;
  onAskAgent: (agent: AgentProfile, prompt: string) => Promise<string>;
}

const DEPARTMENTS: Array<Department | 'All'> = [
  'All',
  'Supervisor',
  'Research',
  'Sales',
  'Engineering',
  'Media',
  'Design',
  'Marketing',
  'Operations',
];

export function AgentsView({
  agents,
  onToggleStatus,
  onAskAgent,
}: AgentsViewProps) {
  const [department, setDepartment] = useState<Department | 'All'>('All');
  const [selectedId, setSelectedId] = useState<string>(agents[0]?.id ?? '');
  const [prompt, setPrompt] = useState('');
  const [response, setResponse] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const visible =
    department === 'All'
      ? agents
      : agents.filter((a) => a.department === department);
  const selectedAgent =
    agents.find((a) => a.id === selectedId) ?? visible[0] ?? null;

  const handleRunAgent = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedAgent) return;
    if (!prompt.trim()) {
      setError('Enter a task prompt for this agent.');
      return;
    }
    setLoading(true);
    setError(null);
    setResponse(null);
    try {
      const output = await onAskAgent(selectedAgent, prompt.trim());
      setResponse(output);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Agent request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full overflow-x-auto">
        {DEPARTMENTS.map((dept) => (
          <button
            key={dept}
            type="button"
            onClick={() => setDepartment(dept)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              department === dept
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {dept}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {visible.map((agent) => {
            const isSelected = selectedAgent?.id === agent.id;
            return (
              <div
                key={agent.id}
                className={`bg-white border rounded-lg p-5 flex flex-col justify-between transition-colors ${
                  isSelected ? 'border-blue-700' : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(agent.id);
                        setResponse(null);
                        setError(null);
                      }}
                      className="text-left focus-visible:outline-2 focus-visible:outline-blue-700 rounded-sm"
                    >
                      <div className="text-xs text-slate-500">
                        {agent.department} · {agent.modelProfile}
                      </div>
                      <h3 className="mt-0.5 text-base font-semibold text-slate-900">
                        {agent.name}
                      </h3>
                      <div className="text-xs font-medium text-slate-700">
                        {agent.role}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onToggleStatus(agent)}
                      aria-label={
                        agent.status === 'active'
                          ? `Pause ${agent.name}`
                          : agent.status === 'reviewing'
                            ? `Activate ${agent.name}`
                            : `Resume ${agent.name}`
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 rounded hover:bg-slate-50 text-slate-700 whitespace-nowrap shrink-0"
                    >
                      {agent.status === 'active' ? (
                        <>
                          <Pause className="w-3 h-3" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3" />
                          <span>
                            {agent.status === 'reviewing' ? 'Activate' : 'Resume'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    {agent.specialty}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <span className="font-medium capitalize">
                    Status:{' '}
                    <span
                      className={
                        agent.status === 'active'
                          ? 'text-emerald-700'
                          : agent.status === 'reviewing'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }
                    >
                      {agent.status}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {agent.tasksCompleted} tasks ·{' '}
                    {formatCurrency(agent.revenueAttributed)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Direct Agent Console */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 lg:sticky lg:top-6">
          {selectedAgent ? (
            <form onSubmit={(e) => void handleRunAgent(e)} className="space-y-4">
              <div>
                <div className="text-xs text-slate-500">
                  Direct Task Runner · {selectedAgent.department}
                </div>
                <h2 className="mt-0.5 text-base font-semibold text-slate-900">
                  {selectedAgent.name} — {selectedAgent.role}
                </h2>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  {selectedAgent.efficiencyNote}
                </p>
              </div>

              <div>
                <label
                  htmlFor="agent-prompt"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Task Prompt
                </label>
                <textarea
                  id="agent-prompt"
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={`Give ${selectedAgent.name} a specific execution task...`}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>{loading ? 'Executing...' : `Run ${selectedAgent.name}`}</span>
              </button>

              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                  {error}
                </div>
              )}

              {response && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                    {selectedAgent.name} Output
                  </div>
                  <p className="text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
                    {response}
                  </p>
                </div>
              )}
            </form>
          ) : (
            <p className="text-sm text-slate-500">
              Select an agent card to assign a direct task.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
