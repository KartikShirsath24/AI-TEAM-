import { useState, type FormEvent } from 'react';
import { MessageSquare, Pause, Play, Send } from 'lucide-react';
import type { AgentMessage, ShirvexAgent, ShirvexAgentId } from '../../types/shirvex';
import { formatShortTimestamp } from '../../utils/shirvexLogic';

interface WorkforceViewProps {
  agents: ShirvexAgent[];
  messages: AgentMessage[];
  selectedAgentId: ShirvexAgentId;
  chatBusy: boolean;
  onSelectAgent: (id: ShirvexAgentId) => void;
  onTogglePause: (id: ShirvexAgentId) => void;
  onSendChat: (agentId: ShirvexAgentId, text: string) => Promise<void>;
}

const STATUS_STYLES: Record<string, string> = {
  idle: 'text-slate-600',
  working: 'text-blue-700',
  reviewing: 'text-amber-700',
  paused: 'text-slate-500',
  error: 'text-red-700',
};

export function WorkforceView({
  agents,
  messages,
  selectedAgentId,
  chatBusy,
  onSelectAgent,
  onTogglePause,
  onSendChat,
}: WorkforceViewProps) {
  const [input, setInput] = useState('');
  const activeAgent = agents.find((a) => a.id === selectedAgentId) ?? agents[0];

  const thread = messages
    .filter(
      (m) =>
        m.kind === 'founder_chat' &&
        ((m.fromId === 'founder' && m.toId === activeAgent.id) ||
          (m.fromId === activeAgent.id && m.toId === 'founder')),
    )
    .slice()
    .reverse();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || chatBusy) return;
    const text = input.trim();
    setInput('');
    await onSendChat(activeAgent.id, text);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left: 8 Agent Roster */}
      <div className="xl:col-span-7 space-y-3">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900">
            SHIRVEX Executive Workforce (8 AI Employees)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Each agent operates with an independent role prompt, retry limit, and shared
            company memory access. Select an agent to inspect responsibilities or chat directly.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {agents.map((agent) => {
            const isSelected = agent.id === activeAgent.id;
            return (
              <div
                key={agent.id}
                onClick={() => onSelectAgent(agent.id)}
                className={`cursor-pointer bg-white border rounded-lg p-4 transition-colors ${
                  isSelected ? 'border-blue-700' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 truncate">
                      {agent.name}
                    </h3>
                    <div className="text-xs text-slate-500 truncate">
                      {agent.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePause(agent.id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-300 rounded text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {agent.status === 'paused' ? (
                      <>
                        <Play className="w-3 h-3" />
                        Resume
                      </>
                    ) : (
                      <>
                        <Pause className="w-3 h-3" />
                        Pause
                      </>
                    )}
                  </button>
                </div>

                <p className="mt-2.5 text-xs text-slate-600 leading-relaxed line-clamp-2">
                  {agent.mission}
                </p>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                  <span className={`font-medium capitalize ${STATUS_STYLES[agent.status] ?? 'text-slate-600'}`}>
                    Status: {agent.status}
                  </span>
                  <span className="text-slate-500 font-mono tabular-nums">
                    {agent.tasksCompleted} done · retry {agent.maxRetries}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Selected Agent Profile & Direct Founder Chat */}
      <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg flex flex-col xl:sticky xl:top-20 max-h-[calc(100vh-110px)]">
        <div className="p-5 border-b border-slate-100">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {activeAgent.name}
              </h3>
              <p className="text-xs text-slate-500">
                {activeAgent.title} · {activeAgent.modelProfile}
              </p>
            </div>
            <span className={`text-xs font-medium capitalize ${STATUS_STYLES[activeAgent.status] ?? 'text-slate-600'}`}>
              {activeAgent.status}
            </span>
          </div>

          <div className="mt-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
              Core Responsibilities
            </div>
            <ul className="mt-1.5 space-y-1 text-xs text-slate-600 list-disc pl-4">
              {activeAgent.responsibilities.slice(0, 4).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="mt-3 text-[11px] text-slate-500">
            Autonomous scope: <span className="text-slate-700">{activeAgent.autonomousScope.join(', ')}</span>
          </div>
        </div>

        {/* Direct Chat History */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 min-h-[220px]">
          {thread.length === 0 ? (
            <div className="py-10 text-center">
              <MessageSquare className="w-5 h-5 text-slate-400 mx-auto" />
              <p className="mt-2 text-xs font-medium text-slate-700">
                Direct channel with {activeAgent.name}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Ask for status, strategy feedback, technical specs, or task guidance.
              </p>
            </div>
          ) : (
            thread.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-md p-3 text-xs leading-relaxed ${
                  msg.fromId === 'founder'
                    ? 'bg-slate-900 text-white ml-6'
                    : 'bg-slate-50 border border-slate-200 text-slate-800 mr-6'
                }`}
              >
                <div className={`text-[10px] mb-1 ${msg.fromId === 'founder' ? 'text-slate-300' : 'text-slate-500'}`}>
                  {msg.fromName} · {formatShortTimestamp(msg.createdAt)}
                </div>
                <div className="whitespace-pre-wrap">{msg.content}</div>
              </div>
            ))
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 border-t border-slate-100 flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Message ${activeAgent.name}...`}
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
          />
          <button
            type="submit"
            disabled={chatBusy || !input.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{chatBusy ? 'Thinking...' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
