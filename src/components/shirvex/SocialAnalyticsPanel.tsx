import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  ExternalLink,
  Instagram,
  Linkedin,
  RefreshCw,
  Send,
  Share2,
  Youtube,
} from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';

type SocialProviderId = 'youtube' | 'x' | 'linkedin' | 'meta';

interface ProviderStatus {
  configured: boolean;
  connected: boolean;
  callbackPath: string;
  label: string;
}

type SocialStatusMap = Record<SocialProviderId, ProviderStatus>;

interface SocialAnalyticsData {
  youtube?: {
    title: string;
    handle: string;
    subscribers: number;
    views: number;
    videos: number;
    recentVideos: Array<{ id: string; title: string; publishedAt: string; views: number }>;
  };
  x?: {
    username: string;
    name: string;
    followers: number;
    following: number;
    tweets: number;
    recentTweets: Array<{ id: string; text: string; likes: number; impressions: number }>;
  };
  linkedin?: { name: string; sub: string };
  meta?: {
    pages: Array<{
      id: string;
      name: string;
      instagramUsername?: string;
      instagramFollowers?: number;
      instagramMediaCount?: number;
    }>;
  };
  errors: Record<string, string>;
}

interface PendingConfirm {
  title: string;
  description: string;
  details?: string;
  confirmLabel: string;
  action: () => Promise<void>;
}

const PROVIDER_META: Record<
  SocialProviderId,
  { secrets: string; desc: string; icon: typeof Youtube }
> = {
  youtube: {
    secrets: 'YOUTUBE_CLIENT_ID & YOUTUBE_CLIENT_SECRET',
    desc: 'Channel analytics & direct MP4 clip uploads from Clip Studio.',
    icon: Youtube,
  },
  x: {
    secrets: 'X_CLIENT_ID & X_CLIENT_SECRET',
    desc: 'Follower metrics, recent post impressions & live posting.',
    icon: Share2,
  },
  linkedin: {
    secrets: 'LINKEDIN_CLIENT_ID & LINKEDIN_CLIENT_SECRET',
    desc: 'Profile verification & publishing company updates.',
    icon: Linkedin,
  },
  meta: {
    secrets: 'META_APP_ID & META_APP_SECRET',
    desc: 'Facebook Pages & linked Instagram Business insights.',
    icon: Instagram,
  },
};

export function SocialAnalyticsPanel() {
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const [status, setStatus] = useState<SocialStatusMap | null>(null);
  const [analytics, setAnalytics] = useState<SocialAnalyticsData | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [connecting, setConnecting] = useState<SocialProviderId | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const [postPlatform, setPostPlatform] = useState<'x' | 'linkedin'>('x');
  const [postText, setPostText] = useState('');
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/social/status', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as SocialStatusMap;
        setStatus(data);
        return data;
      }
    } catch {
      // ignore transient network errors
    }
    return null;
  }, []);

  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const res = await fetch('/api/social/analytics', { credentials: 'include' });
      if (res.ok) {
        setAnalytics((await res.json()) as SocialAnalyticsData);
      }
    } catch {
      setNotice({ kind: 'error', text: 'Unable to load social analytics right now.' });
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus().then((map) => {
      if (map && Object.values(map).some((p) => p.connected)) {
        void loadAnalytics();
      }
    });
  }, [loadStatus, loadAnalytics]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const payload = event.data as { type?: string; provider?: string; error?: string } | null;
      if (!payload || !payload.type) return;
      if (payload.type === 'OAUTH_AUTH_SUCCESS' && payload.provider) {
        setConnecting(null);
        setNotice({ kind: 'ok', text: `${payload.provider.toUpperCase()} connected successfully.` });
        void loadStatus().then(() => loadAnalytics());
      } else if (payload.type === 'OAUTH_AUTH_ERROR' && payload.provider) {
        setConnecting(null);
        setNotice({ kind: 'error', text: payload.error || 'Connection cancelled or failed.' });
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [loadStatus, loadAnalytics]);

  const handleConnect = async (providerId: SocialProviderId) => {
    setNotice(null);
    setConnecting(providerId);
    try {
      const res = await fetch(`/api/social/${providerId}/auth/url`, { credentials: 'include' });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setConnecting(null);
        setNotice({ kind: 'error', text: data.error || 'Unable to start connection.' });
        return;
      }
      const win = window.open(data.url, `shirvex_${providerId}_oauth`, 'width=600,height=720');
      if (!win) {
        setConnecting(null);
        setNotice({ kind: 'error', text: 'Popup blocked. Allow popups for this site and retry.' });
        return;
      }
      popupRef.current = win;
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(() => {
        if (win.closed) {
          if (pollRef.current) window.clearInterval(pollRef.current);
          pollRef.current = null;
          popupRef.current = null;
          setConnecting(null);
          void loadStatus().then((map) => {
            if (map?.[providerId]?.connected) void loadAnalytics();
          });
        }
      }, 600);
    } catch (err) {
      setConnecting(null);
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Connection failed.' });
    }
  };

  const handleDisconnect = async (providerId: SocialProviderId) => {
    try {
      await fetch(`/api/social/${providerId}/logout`, {
        method: 'POST',
        credentials: 'include',
      });
      setNotice({ kind: 'ok', text: `${providerId.toUpperCase()} disconnected.` });
      await loadStatus();
      await loadAnalytics();
    } catch {
      setNotice({ kind: 'error', text: 'Could not disconnect platform.' });
    }
  };

  const requestPublishPost = () => {
    if (!postText.trim()) return;
    const platformName = postPlatform === 'x' ? 'X (Twitter)' : 'LinkedIn';
    setConfirmState({
      title: `Publish post to ${platformName}?`,
      description: `This publishes your update live to your connected ${platformName} account.`,
      details: postText.trim(),
      confirmLabel: `Publish to ${platformName}`,
      action: async () => {
        const res = await fetch(`/api/social/${postPlatform}/post`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: postText.trim() }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string; url?: string };
        if (!res.ok) throw new Error(data.error || `${platformName} publish failed.`);
        setPostText('');
        setNotice({
          kind: 'ok',
          text: data.url
            ? `Published to ${platformName}: ${data.url}`
            : `Published to ${platformName}.`,
        });
        void loadAnalytics();
      },
    });
  };

  const runConfirmed = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Action failed.' });
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const anyConnected = Boolean(status && Object.values(status).some((p) => p.connected));
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-slate-800" />
            <h2 className="text-base font-semibold text-slate-900">
              Social Media &amp; Marketing Analytics
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Connect official developer OAuth apps for live channel insights, publishing, and clip uploads. No simulated metrics are shown.
          </p>
        </div>
        {anyConnected && (
          <button
            type="button"
            disabled={loadingAnalytics}
            onClick={() => void loadAnalytics()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingAnalytics ? 'animate-spin' : ''}`} />
            Refresh Analytics
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`px-3.5 py-2 rounded-md border text-xs ${
            notice.kind === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 4 Provider Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {(['youtube', 'x', 'linkedin', 'meta'] as SocialProviderId[]).map((id) => {
          const info = status?.[id];
          const meta = PROVIDER_META[id];
          const Icon = meta.icon;
          const callbackUrl = `${origin}${info?.callbackPath ?? `/auth/callback/${id}`}`;

          return (
            <div
              key={id}
              className="border border-slate-200 rounded-lg p-4 space-y-2.5 bg-slate-50/40"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Icon className="w-4 h-4 text-slate-800 shrink-0" />
                    <h3 className="text-xs font-semibold text-slate-900">
                      {info?.label ?? id.toUpperCase()}
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">{meta.desc}</p>
                </div>

                {info?.connected ? (
                  <button
                    type="button"
                    onClick={() => void handleDisconnect(id)}
                    className="px-2.5 py-1 text-[11px] font-medium text-red-700 border border-red-200 bg-white rounded-md hover:bg-red-50 shrink-0"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={connecting === id}
                    onClick={() => void handleConnect(id)}
                    className="px-3 py-1 text-[11px] font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60 shrink-0"
                  >
                    {connecting === id ? 'Connecting...' : 'Connect'}
                  </button>
                )}
              </div>

              {!info?.connected && (
                <div className="text-[10px] text-slate-500 space-y-0.5 pt-1 border-t border-slate-200/70">
                  <div>
                    Status:{' '}
                    <span className={info?.configured ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
                      {info?.configured
                        ? 'Credentials detected — ready to connect'
                        : `Add ${meta.secrets} in Settings > Secrets`}
                    </span>
                  </div>
                  <div className="truncate font-mono text-slate-700">
                    Callback: {callbackUrl}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Live Analytics Readout */}
      {anyConnected && analytics && (
        <div className="pt-3 border-t border-slate-100 space-y-4">
          <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
            Live Account Insights
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {analytics.youtube && (
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-900">
                  YouTube · {analytics.youtube.title}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center py-2 bg-slate-50 rounded-md">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {analytics.youtube.subscribers.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500">Subscribers</div>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {analytics.youtube.views.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500">Views</div>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {analytics.youtube.videos.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500">Videos</div>
                  </div>
                </div>
                {analytics.youtube.recentVideos.length > 0 && (
                  <div className="space-y-1">
                    {analytics.youtube.recentVideos.map((v) => (
                      <a
                        key={v.id}
                        href={`https://www.youtube.com/watch?v=${v.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between text-[11px] text-slate-700 hover:text-blue-700 gap-2"
                      >
                        <span className="truncate">{v.title}</span>
                        <span className="text-slate-500 shrink-0 inline-flex items-center gap-1">
                          {v.views.toLocaleString()} views <ExternalLink className="w-2.5 h-2.5" />
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {analytics.x && (
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-900">
                  X · @{analytics.x.username}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center py-2 bg-slate-50 rounded-md">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {analytics.x.followers.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500">Followers</div>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {analytics.x.following.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500">Following</div>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {analytics.x.tweets.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500">Posts</div>
                  </div>
                </div>
                {analytics.x.recentTweets.length > 0 && (
                  <div className="space-y-1">
                    {analytics.x.recentTweets.slice(0, 3).map((t) => (
                      <div key={t.id} className="text-[11px] text-slate-700 truncate">
                        {t.text}{' '}
                        <span className="text-slate-400">
                          ({t.likes} likes · {t.impressions} impr)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {analytics.meta && (
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-900">
                  Meta &amp; Instagram Pages ({analytics.meta.pages.length})
                </div>
                {analytics.meta.pages.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No Facebook Pages linked to this Meta account.
                  </p>
                ) : (
                  analytics.meta.pages.map((p) => (
                    <div key={p.id} className="text-xs text-slate-700 flex items-center justify-between gap-2">
                      <span className="font-medium truncate">
                        {p.name}
                        {p.instagramUsername ? ` · @${p.instagramUsername}` : ''}
                      </span>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {p.instagramFollowers !== undefined
                          ? `${p.instagramFollowers.toLocaleString()} followers`
                          : 'No IG linked'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {analytics.linkedin && (
              <div className="border border-slate-200 rounded-lg p-4 space-y-1">
                <div className="text-xs font-semibold text-slate-900">
                  LinkedIn · {analytics.linkedin.name}
                </div>
                <p className="text-[11px] text-slate-500">
                  Connected and ready for member post publishing.
                </p>
              </div>
            )}
          </div>

          {Object.keys(analytics.errors).length > 0 && (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2.5">
              {Object.entries(analytics.errors)
                .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
                .join(' · ')}
            </div>
          )}
        </div>
      )}

      {/* Quick Social Post Composer (only when X or LinkedIn is connected) */}
      {(status?.x?.connected || status?.linkedin?.connected) && (
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-900">Publish Marketing Update</h3>
            <select
              value={postPlatform}
              onChange={(e) => setPostPlatform(e.target.value as 'x' | 'linkedin')}
              className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white"
            >
              {status?.x?.connected && <option value="x">X (Twitter)</option>}
              {status?.linkedin?.connected && <option value="linkedin">LinkedIn</option>}
            </select>
          </div>
          <textarea
            rows={2}
            value={postText}
            onChange={(e) => setPostText(e.target.value)}
            maxLength={postPlatform === 'x' ? 280 : 2800}
            placeholder="Write a marketing post or clip announcement..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {postText.length}/{postPlatform === 'x' ? 280 : 2800} characters
            </span>
            <button
              type="button"
              disabled={!postText.trim()}
              onClick={requestPublishPost}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Publish Post
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        busy={confirmBusy}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => void runConfirmed()}
      />
    </section>
  );
}
