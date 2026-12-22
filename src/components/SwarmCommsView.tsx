import { useState, type FormEvent } from 'react';
import { Check, Send } from 'lucide-react';
import type { Channel, SwarmMessage } from '../types';

interface SwarmCommsViewProps {
  messages: SwarmMessage[];
  onRunCollaboration: (directive: string, channel: Channel) => Promise<void>;
  onResolveMessage: (id: string) => Promise<void>;
  running: boolean;
}

const CHANNELS: Array<{ value: Channel | 'all'; label: string }> = [
  { value: 'all', label: 'All Channels' },
  { value: 'civil-3d', label: 'Civil 3D' },
  { value: 'content-rewards', label: 'Content Rewards' },
  { value: 'sales-ops', label: 'Sales Ops' },
  { value: 'supervisor', label: 'Supervisor' },
  { value: 'general', label: 'General' },
];

const COLLAB_IMAGE = '/src/assets/images/swarm_collab_visual_1797867458066.jpg';

export function SwarmCommsView({
  messages,
  onRunCollaboration,
  onResolveMessage,
  running,
}: SwarmCommsViewProps) {
  const [selectedChannel, setSelectedChannel] = useState<Channel | 'all'>('all');
  const [composeChannel, setComposeChannel] = useState<Channel>('civil-3d');
  const [directive, setDirective] = useState('');
  const [error, setError] = useState<string | null>(null);

  const visibleMessages =
    selectedChannel === 'all'
      ? messages
      : messages.filter((m) => m.channel === selectedChannel);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = directive.trim();
    if (!trimmed) {
      setError('Enter a clear task or directive for the agent team.');
      return;
    }
    setError(null);
    await onRunCollaboration(trimmed, composeChannel);
    setDirective('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      {/* Main Feed */}
      <div className="lg:col-span-2 space-y-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full overflow-x-auto">
          {CHANNELS.map((ch) => (
            <button
              key={ch.value}
              type="button"
              onClick={() => setSelectedChannel(ch.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedChannel === ch.value
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {visibleMessages.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-900">
                No messages in this channel
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Dispatch a directive on the right to start a live multi-agent
                handoff round.
              </p>
            </div>
          ) : (
            visibleMessages.map((msg) => (
              <article key={msg.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {msg.fromAgentName}{' '}
                      <span className="font-normal text-slate-400">→</span>{' '}
                      {msg.toAgentName}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 flex items-center gap-2">
                      <span>{msg.channel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{msg.messageType}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(msg.createdAt).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                  {msg.status === 'open' ? (
                    <button
                      type="button"
                      onClick={() => void onResolveMessage(msg.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-200 rounded hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Check className="w-3 h-3" />
                      <span>Mark resolved</span>
                    </button>
                  ) : (
                    <span className="text-xs font-medium text-emerald-700">
                      Resolved
                    </span>
                  )}
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
                  {msg.content}
                </p>
              </article>
            ))
          )}
        </div>
      </div>

      {/* Directive Composer + Context Visual */}
      <div className="space-y-4">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Dispatch Swarm Directive
            </h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Assign a goal and watch specialist agents collaborate in sequence
              with a final profitability audit from Sentinel.
            </p>
          </div>

          <div>
            <label
              htmlFor="compose-channel"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Target Channel
            </label>
            <select
              id="compose-channel"
              value={composeChannel}
              onChange={(e) => setComposeChannel(e.target.value as Channel)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-900 focus:border-blue-700 focus:outline-none"
            >
              <option value="civil-3d">Civil 3D Modeling</option>
              <option value="content-rewards">Content Rewards</option>
              <option value="sales-ops">Sales Ops &amp; Closing</option>
              <option value="supervisor">Supervisor Escalation</option>
              <option value="general">General Swarm</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="swarm-directive"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Directive
            </label>
            <textarea
              id="swarm-directive"
              rows={4}
              value={directive}
              onChange={(e) => setDirective(e.target.value)}
              placeholder="Example: Research a mid-size civil engineering firm needing 3D bridge BIM visualization and draft an outreach pitch."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none resize-none"
            />
            {error && <p className="mt-1.5 text-xs text-red-700">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={running}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>{running ? 'Running handoff...' : 'Run Collaboration'}</span>
          </button>

          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500">
              Quick prompts
            </div>
            {[
              'Plan 3 viral clip hooks for a $2.50 CPM creator reward pool.',
              'Qualify a civil engineering firm needing drone LiDAR terrain modeling.',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setDirective(sample)}
                className="block w-full text-left text-xs text-blue-700 hover:text-blue-800 hover:underline"
              >
                {sample}
              </button>
            ))}
          </div>
        </form>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="aspect-[4/3] bg-slate-100">
            <img
              src={COLLAB_IMAGE}
              alt="Architectural drafting sheets and precision calipers representing coordinated workflow planning"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <div className="p-4">
            <div className="text-xs font-medium text-slate-900">
              Low-Waste Routing Protocol
            </div>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Collaboration rounds pass compact structured context using fast
              inference settings, keeping API consumption tight while preserving
              full Sentinel QA review.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
