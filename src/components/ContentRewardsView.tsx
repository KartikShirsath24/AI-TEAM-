import { useState, type FormEvent } from 'react';
import { Plus, Trash2, Wand2, X } from 'lucide-react';
import type {
  AgentProfile,
  CampaignPlatform,
  CampaignStatus,
  ContentCampaign,
} from '../types';
import {
  calculateCampaignPayout,
  formatCurrency,
  validateCampaignInput,
} from '../utils/metrics';

interface ContentRewardsViewProps {
  campaigns: ContentCampaign[];
  agents: AgentProfile[];
  onCreateCampaign: (input: {
    creatorName: string;
    platform: CampaignPlatform;
    title: string;
    cpmRate: number;
    views: number;
    assignedAgentId: string;
  }) => Promise<void>;
  onUpdateCampaign: (
    campaign: ContentCampaign,
    updates: Partial<Pick<ContentCampaign, 'status' | 'views' | 'estimatedPayout'>>,
  ) => Promise<void>;
  onGenerateHook: (campaign: ContentCampaign) => Promise<void>;
  onDeleteCampaign: (id: string) => Promise<void>;
  generatingId: string | null;
}

const STUDIO_IMAGE = '/src/assets/images/content_reward_studio_1797867455664.jpg';

const PLATFORMS: CampaignPlatform[] = [
  'Whop Rewards',
  'YouTube Shorts',
  'TikTok',
  'Instagram Reels',
  'X Video',
];

export function ContentRewardsView({
  campaigns,
  agents,
  onCreateCampaign,
  onUpdateCampaign,
  onGenerateHook,
  onDeleteCampaign,
  generatingId,
}: ContentRewardsViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [creatorName, setCreatorName] = useState('');
  const [platform, setPlatform] = useState<CampaignPlatform>('Whop Rewards');
  const [title, setTitle] = useState('');
  const [cpmRate, setCpmRate] = useState('2.5');
  const [views, setViews] = useState('25000');
  const [assignedAgentId, setAssignedAgentId] = useState(
    agents.find((a) => a.name === 'ClipForge')?.id ?? agents[0]?.id ?? 'agent-clipforge',
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const totalViews = campaigns.reduce((s, c) => s + c.views, 0);
  const totalPayout = campaigns.reduce((s, c) => s + c.estimatedPayout, 0);
  const previewPayout = calculateCampaignPayout(Number(views), Number(cpmRate));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numericCpm = Number(cpmRate);
    const numericViews = Number(views);
    const err = validateCampaignInput({
      creatorName,
      platform,
      title,
      cpmRate: numericCpm,
      views: numericViews,
    });
    if (err) {
      setFormError(err);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await onCreateCampaign({
        creatorName: creatorName.trim(),
        platform,
        title: title.trim(),
        cpmRate: numericCpm,
        views: numericViews,
        assignedAgentId,
      });
      setCreatorName('');
      setTitle('');
      setViews('25000');
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Feature Header Split */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden grid grid-cols-1 lg:grid-cols-5 items-stretch">
        <div className="lg:col-span-3 p-6 flex flex-col justify-between">
          <div>
            <div className="text-xs text-slate-500">
              Free-Source Monetization · ClipForge &amp; GrowthOps
            </div>
            <h2 className="mt-1.5 text-xl font-semibold text-slate-900">
              Influencer Content Rewards &amp; Clip Pools
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
              Track view-based payouts from Whop Rewards, YouTube Shorts, TikTok,
              and Reels. ClipForge drafts retention-focused 30-second hook scripts
              while GrowthOps monitors CPM yield across active creator pools.
            </p>
          </div>
          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-6">
              <div>
                <div className="text-xs text-slate-500">Total Views</div>
                <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                  {totalViews.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Projected Earnings</div>
                <div className="text-lg font-semibold font-mono tabular-nums text-emerald-700">
                  {formatCurrency(totalPayout)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Campaign</span>
            </button>
          </div>
        </div>
        <div className="lg:col-span-2 bg-slate-100 min-h-[200px]">
          <img
            src={STUDIO_IMAGE}
            alt="Minimalist video editing workstation displaying vertical short-form clip timelines"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        </div>
      </section>

      {/* Campaign Grid */}
      {campaigns.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            No content reward campaigns tracked yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Add a creator clip pool to calculate CPM payouts and generate edit
            scripts.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {campaigns.map((camp) => {
            const locked = camp.status === 'completed';
            return (
              <article
                key={camp.id}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500">
                        {camp.platform} · {camp.creatorName}
                      </div>
                      <h3 className="mt-0.5 text-base font-semibold text-slate-900">
                        {camp.title}
                      </h3>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${camp.title}`}
                      onClick={() => void onDeleteCampaign(camp.id)}
                      className="p-1.5 text-slate-400 hover:text-red-700 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-3 py-3 border-y border-slate-100">
                    <div>
                      <div className="text-[11px] text-slate-500">CPM Rate</div>
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                        {formatCurrency(camp.cpmRate)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Views</div>
                      <div className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                        {camp.views.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Est. Payout</div>
                      <div className="text-sm font-semibold font-mono tabular-nums text-emerald-700">
                        {formatCurrency(camp.estimatedPayout)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="text-xs font-medium text-slate-500 mb-1.5">
                      Clip Hook &amp; Cut Plan
                    </div>
                    {camp.hookScript ? (
                      <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-wrap bg-slate-50 border border-slate-200 rounded-md p-3">
                        {camp.hookScript}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No edit script yet. Ask ClipForge to generate a
                        retention hook and pacing plan.
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  {locked ? (
                    <span className="text-xs font-medium text-emerald-700">
                      Settled &amp; Completed
                    </span>
                  ) : (
                    <select
                      aria-label={`Status for ${camp.title}`}
                      value={camp.status}
                      onChange={(e) =>
                        void onUpdateCampaign(camp, {
                          status: e.target.value as CampaignStatus,
                        })
                      }
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white text-slate-800 focus:border-blue-700 focus:outline-none"
                    >
                      <option value="researching">Researching</option>
                      <option value="editing">Editing</option>
                      <option value="submitted">Submitted</option>
                      <option value="paying">Paying Out</option>
                      <option value="completed">Complete (+Revenue)</option>
                    </select>
                  )}

                  <div className="flex items-center gap-2">
                    {!locked && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextViews = camp.views + 5000;
                          void onUpdateCampaign(camp, {
                            views: nextViews,
                            estimatedPayout: calculateCampaignPayout(
                              nextViews,
                              camp.cpmRate,
                            ),
                          });
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap"
                      >
                        +5K views
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={generatingId === camp.id || locked}
                      onClick={() => void onGenerateHook(camp)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 rounded hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>
                        {generatingId === camp.id ? 'Writing...' : 'Draft hook'}
                      </span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add Campaign Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-campaign-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2
                id="add-campaign-title"
                className="text-lg font-semibold text-slate-900"
              >
                Add Content Reward Campaign
              </h2>
              <button
                type="button"
                aria-label="Close add campaign modal"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              <div>
                <label htmlFor="camp-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Campaign Title
                </label>
                <input
                  id="camp-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Tech Founder Keynotes Clipping Pool"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="camp-creator" className="block text-xs font-medium text-slate-700 mb-1">
                    Creator / Channel
                  </label>
                  <input
                    id="camp-creator"
                    value={creatorName}
                    onChange={(e) => setCreatorName(e.target.value)}
                    placeholder="Creator Playbook"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="camp-platform" className="block text-xs font-medium text-slate-700 mb-1">
                    Platform
                  </label>
                  <select
                    id="camp-platform"
                    value={platform}
                    onChange={(e) =>
                      setPlatform(e.target.value as CampaignPlatform)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:border-blue-700 focus:outline-none"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="camp-cpm" className="block text-xs font-medium text-slate-700 mb-1">
                    CPM Rate (USD per 1K views)
                  </label>
                  <input
                    id="camp-cpm"
                    type="number"
                    min="0"
                    step="0.05"
                    value={cpmRate}
                    onChange={(e) => setCpmRate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="camp-views" className="block text-xs font-medium text-slate-700 mb-1">
                    Current / Target Views
                  </label>
                  <input
                    id="camp-views"
                    type="number"
                    min="0"
                    step="1"
                    value={views}
                    onChange={(e) => setViews(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="camp-agent" className="block text-xs font-medium text-slate-700 mb-1">
                  Assigned Agent
                </label>
                <select
                  id="camp-agent"
                  value={assignedAgentId}
                  onChange={(e) => setAssignedAgentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:border-blue-700 focus:outline-none"
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between text-xs">
                <span className="text-slate-600">Calculated payout estimate</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700">
                  {formatCurrency(previewPayout)}
                </span>
              </div>

              {formError && <p className="text-xs text-red-700">{formError}</p>}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Save Campaign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
