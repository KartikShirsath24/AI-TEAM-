import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Calendar,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  GitBranch,
  Mail,
  RefreshCw,
  RotateCcw,
  Send,
} from 'lucide-react';
import type {
  CompanyReport,
  FinanceEntry,
  SalesLead,
  ShirvexSettings,
} from '../../types/shirvex';
import {
  createCalendarEvent,
  createGmailDraft,
  createShirvexSpreadsheet,
  listCalendarEvents,
  listDriveFiles,
  listGmailMessages,
  saveTextFileToDrive,
  sendGmailMessage,
  type CalendarEventSummary,
  type DriveFileSummary,
  type GmailSummary,
} from '../../lib/workspaceApi';
import { testWebhookApi } from '../../lib/shirvexApi';
import { isValidWebhookUrl } from '../../utils/shirvexLogic';
import { ConfirmModal } from '../ConfirmModal';
import { GoogleSignInButton } from '../GoogleSignInButton';
import { SocialAnalyticsPanel } from './SocialAnalyticsPanel';

interface IntegrationsViewProps {
  settings: ShirvexSettings;
  isCloudSynced: boolean;
  workspaceToken: string | null;
  finances: FinanceEntry[];
  leads: SalesLead[];
  reports: CompanyReport[];
  onConnectGoogle: () => Promise<void>;
  onSaveSettings: (next: ShirvexSettings) => void;
  onResetWorkspace: () => void;
}

interface PendingConfirm {
  title: string;
  description: string;
  details?: string;
  confirmLabel: string;
  action: () => Promise<void>;
}

interface GitHubRepo {
  id: number;
  name: string;
  url: string;
  private: boolean;
  updatedAt: string;
}

export function IntegrationsView({
  settings,
  isCloudSynced,
  workspaceToken,
  finances,
  leads,
  reports,
  onConnectGoogle,
  onSaveSettings,
  onResetWorkspace,
}: IntegrationsViewProps) {
  const [draft, setDraft] = useState<ShirvexSettings>(() => ({
    ...settings,
    scheduleTimes: settings.scheduleTimes ?? {
      morning: '09:00',
      daytime: '14:00',
      evening: '18:00',
    },
  }));
  const [savedNotice, setSavedNotice] = useState('');
  const [toolNotice, setToolNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Google Workspace live states
  const [emails, setEmails] = useState<GmailSummary[]>([]);
  const [events, setEvents] = useState<CalendarEventSummary[]>([]);
  const [files, setFiles] = useState<DriveFileSummary[]>([]);
  const [loadingGoogle, setLoadingGoogle] = useState(false);

  // Gmail composer
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');

  // Calendar composer
  const [calTitle, setCalTitle] = useState('SHIRVEX Daily Strategy Sync');
  const [calStart, setCalStart] = useState(() => {
    const d = new Date();
    d.setHours(d.getHours() + 1, 0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });

  // GitHub OAuth popup state
  const [githubConfigured, setGithubConfigured] = useState(false);
  const [githubConnected, setGithubConnected] = useState(false);
  const [githubConnecting, setGithubConnecting] = useState(false);
  const [githubLogin, setGithubLogin] = useState('');
  const [githubRepos, setGithubRepos] = useState<GitHubRepo[]>([]);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Webhook tester
  const [webhookStatus, setWebhookStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const loadGitHubStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/github/status', { credentials: 'include' });
      if (!res.ok) return;
      const data = (await res.json()) as { configured: boolean; connected: boolean };
      setGithubConfigured(data.configured);
      setGithubConnected(data.connected);
      if (data.connected) {
        const repoRes = await fetch('/api/github/repos', { credentials: 'include' });
        if (repoRes.ok) {
          const payload = (await repoRes.json()) as { login: string; repos: GitHubRepo[] };
          setGithubLogin(payload.login);
          setGithubRepos(payload.repos);
        }
      } else {
        setGithubLogin('');
        setGithubRepos([]);
      }
    } catch {
      // Ignore transient status failures
    }
  }, []);

  useEffect(() => {
    void loadGitHubStatus();
  }, [loadGitHubStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setGithubConnecting(false);
        setToolNotice({ kind: 'ok', text: 'GitHub connected successfully.' });
        void loadGitHubStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setGithubConnecting(false);
        setToolNotice({
          kind: 'err',
          text: event.data.error || 'GitHub authentication failed.',
        });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [loadGitHubStatus]);

  const loadGoogleData = useCallback(async () => {
    if (!workspaceToken) return;
    setLoadingGoogle(true);
    setToolNotice(null);
    try {
      const [msgs, evs, fls] = await Promise.all([
        listGmailMessages(workspaceToken, 5),
        listCalendarEvents(workspaceToken, 5),
        listDriveFiles(workspaceToken, 6),
      ]);
      setEmails(msgs);
      setEvents(evs);
      setFiles(fls);
    } catch (err) {
      setToolNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to load Google Workspace data.',
      });
    } finally {
      setLoadingGoogle(false);
    }
  }, [workspaceToken]);

  useEffect(() => {
    if (workspaceToken) void loadGoogleData();
  }, [workspaceToken, loadGoogleData]);

  const executeConfirm = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
    } catch (err) {
      setToolNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Operation failed.',
      });
    } finally {
      setConfirmBusy(false);
      setConfirmState(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!workspaceToken || !mailTo.trim() || !mailSubject.trim()) return;
    setToolNotice(null);
    try {
      await createGmailDraft(workspaceToken, {
        to: mailTo.trim(),
        subject: mailSubject.trim(),
        body: mailBody,
      });
      setToolNotice({ kind: 'ok', text: `Gmail draft saved for ${mailTo.trim()}.` });
    } catch (err) {
      setToolNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to create Gmail draft.',
      });
    }
  };

  const requestSendEmail = () => {
    if (!workspaceToken || !mailTo.trim() || !mailSubject.trim()) return;
    setConfirmState({
      title: 'Send email via Gmail?',
      description: 'This sends a real email immediately from your connected Google account.',
      details: `To: ${mailTo.trim()}\nSubject: ${mailSubject.trim()}\n\n${mailBody}`,
      confirmLabel: 'Confirm & Send Email',
      action: async () => {
        await sendGmailMessage(workspaceToken, {
          to: mailTo.trim(),
          subject: mailSubject.trim(),
          body: mailBody,
        });
        setToolNotice({ kind: 'ok', text: `Email sent to ${mailTo.trim()}.` });
        setMailTo('');
        setMailSubject('');
        setMailBody('');
        await loadGoogleData();
      },
    });
  };

  const requestScheduleEvent = () => {
    if (!workspaceToken || !calTitle.trim() || !calStart) return;
    const startDate = new Date(calStart);
    const endDate = new Date(startDate.getTime() + 30 * 60 * 1000);
    setConfirmState({
      title: 'Create Google Calendar event?',
      description: 'This adds a 30-minute event to your primary Google Calendar.',
      details: `Title: ${calTitle.trim()}\nStart: ${startDate.toLocaleString()}\nEnd: ${endDate.toLocaleString()}`,
      confirmLabel: 'Create Event',
      action: async () => {
        await createCalendarEvent(workspaceToken, {
          summary: calTitle.trim(),
          description: 'Scheduled from SHIRVEX Autonomous AI Company Control Center.',
          startIso: startDate.toISOString(),
          endIso: endDate.toISOString(),
        });
        setToolNotice({ kind: 'ok', text: `Calendar event "${calTitle.trim()}" created.` });
        await loadGoogleData();
      },
    });
  };

  const requestSaveReportDrive = () => {
    if (!workspaceToken) return;
    const latest = reports[0];
    const name = latest
      ? `SHIRVEX - ${latest.title}.txt`
      : `SHIRVEX Status Snapshot ${new Date().toISOString().slice(0, 10)}.txt`;
    const content = latest
      ? `${latest.title}\n\n${latest.summary}\n\nRecommendations:\n${latest.recommendations.map((r) => `- ${r}`).join('\n')}`
      : `SHIRVEX Workspace Snapshot\n\nLeads tracked: ${leads.length}\nFinance ledger entries: ${finances.length}\nReports generated: ${reports.length}`;

    setConfirmState({
      title: 'Save file to Google Drive?',
      description: 'Creates a new text file in your Google Drive.',
      details: `File: ${name}`,
      confirmLabel: 'Save to Drive',
      action: async () => {
        await saveTextFileToDrive(workspaceToken, { name, content });
        setToolNotice({ kind: 'ok', text: `Saved "${name}" to Google Drive.` });
        await loadGoogleData();
      },
    });
  };

  const requestExportSheet = () => {
    if (!workspaceToken) return;
    const title = `SHIRVEX Ledger ${new Date().toISOString().slice(0, 10)}`;
    setConfirmState({
      title: 'Create Google Sheet export?',
      description: 'Creates a new spreadsheet with Finance Ledger and Sales Pipeline tabs.',
      details: `Title: ${title}\nFinance entries: ${finances.length}\nCRM leads: ${leads.length}`,
      confirmLabel: 'Create Google Sheet',
      action: async () => {
        const res = await createShirvexSpreadsheet(workspaceToken, { title, finances, leads });
        setToolNotice({
          kind: 'ok',
          text: `Google Sheet created: ${title}.`,
        });
        await loadGoogleData();
        void res;
      },
    });
  };

  const handleConnectGitHub = async () => {
    setToolNotice(null);
    setGithubConnecting(true);
    try {
      const response = await fetch('/api/github/auth/url', { credentials: 'include' });
      const data = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        throw new Error(data.error || 'Failed to start GitHub connection.');
      }
      const popup = window.open(data.url, 'github_oauth_popup', 'width=600,height=700');
      if (!popup) {
        setGithubConnecting(false);
        setToolNotice({
          kind: 'err',
          text: 'Popups were blocked. Allow popups for this site and try again.',
        });
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setGithubConnecting(false);
        await loadGitHubStatus();
      }, 500);
    } catch (err) {
      setGithubConnecting(false);
      setToolNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'GitHub connection failed.',
      });
    }
  };

  const handleDisconnectGitHub = async () => {
    try {
      await fetch('/api/github/logout', { method: 'POST', credentials: 'include' });
      setGithubConnected(false);
      setGithubLogin('');
      setGithubRepos([]);
      setToolNotice({ kind: 'ok', text: 'GitHub disconnected.' });
    } catch {
      setToolNotice({ kind: 'err', text: 'Unable to disconnect GitHub.' });
    }
  };

  const handleSaveSettings = (e: FormEvent) => {
    e.preventDefault();
    if (!isValidWebhookUrl(draft.webhookUrl)) {
      setSavedNotice('Webhook URL must be a public HTTPS URL (no localhost or private IPs).');
      return;
    }
    onSaveSettings(draft);
    setSavedNotice('Configuration & automatic schedule saved.');
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const handleTestWebhook = async () => {
    if (!draft.webhookUrl.trim()) {
      setWebhookStatus({ kind: 'err', text: 'Enter an HTTPS webhook URL first.' });
      return;
    }
    setTestingWebhook(true);
    setWebhookStatus(null);
    try {
      const res = await testWebhookApi({
        url: draft.webhookUrl.trim(),
        payload: { source: 'SHIRVEX', event: 'connectivity_test', timestamp: new Date().toISOString() },
      });
      setWebhookStatus({
        kind: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `Delivered (HTTP ${res.status} ${res.statusText})`
          : `Endpoint responded with HTTP ${res.status} ${res.statusText}`,
      });
    } catch (err) {
      setWebhookStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Webhook test failed.',
      });
    } finally {
      setTestingWebhook(false);
    }
  };

  return (
    <div className="space-y-6">
      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        details={confirmState?.details}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        busy={confirmBusy}
        onConfirm={() => void executeConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      {toolNotice && (
        <div
          role="status"
          className={`px-4 py-3 rounded-md border text-xs ${
            toolNotice.kind === 'err'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {toolNotice.text}
        </div>
      )}

      {/* 1. Google Workspace Live Connections (Gmail, Calendar, Drive, Sheets) */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Google Workspace (Gmail, Calendar, Drive &amp; Sheets)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {workspaceToken
                ? 'Connected in this session (token held in memory only). All sends and writes ask for confirmation first.'
                : 'Connect your Google account to let SHIRVEX read inbox updates, draft/send emails, schedule routines, save Drive files, and export Sheets.'}
            </p>
          </div>
          {workspaceToken ? (
            <button
              type="button"
              disabled={loadingGoogle}
              onClick={() => void loadGoogleData()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingGoogle ? 'animate-spin' : ''}`} />
              Refresh Live Data
            </button>
          ) : (
            <GoogleSignInButton
              onClick={() => void onConnectGoogle()}
              label="Connect Google Workspace"
            />
          )}
        </div>

        {workspaceToken && (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Gmail */}
            <div className="border border-slate-200 rounded-md p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Mail className="w-4 h-4 text-blue-700" />
                Gmail Inbox &amp; Outreach
              </div>
              <div className="space-y-2 max-h-36 overflow-y-auto divide-y divide-slate-100">
                {emails.length === 0 ? (
                  <p className="text-xs text-slate-500">No recent inbox messages loaded.</p>
                ) : (
                  emails.map((m) => (
                    <div key={m.id} className="pt-2 first:pt-0 text-xs">
                      <div className="font-medium text-slate-900 truncate">{m.subject}</div>
                      <div className="text-[11px] text-slate-500 truncate">{m.from}</div>
                    </div>
                  ))
                )}
              </div>
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <input
                  value={mailTo}
                  onChange={(e) => setMailTo(e.target.value)}
                  placeholder="Recipient email"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
                <input
                  value={mailSubject}
                  onChange={(e) => setMailSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
                <textarea
                  rows={2}
                  value={mailBody}
                  onChange={(e) => setMailBody(e.target.value)}
                  placeholder="Message body..."
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!mailTo.trim() || !mailSubject.trim()}
                    onClick={() => void handleSaveDraft()}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={!mailTo.trim() || !mailSubject.trim()}
                    onClick={requestSendEmail}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
                  >
                    Send Email
                  </button>
                </div>
              </div>
            </div>

            {/* Calendar + Drive + Sheets */}
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-md p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Calendar className="w-4 h-4 text-blue-700" />
                  Google Calendar
                </div>
                <div className="space-y-1.5 max-h-24 overflow-y-auto">
                  {events.length === 0 ? (
                    <p className="text-xs text-slate-500">No upcoming events found.</p>
                  ) : (
                    events.map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-800 truncate">{ev.summary}</span>
                        <span className="text-[11px] text-slate-500 font-mono whitespace-nowrap">
                          {ev.start ? new Date(ev.start).toLocaleDateString() : ''}
                        </span>
                      </div>
                    ))
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                  <input
                    value={calTitle}
                    onChange={(e) => setCalTitle(e.target.value)}
                    placeholder="Event title"
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                  <input
                    type="datetime-local"
                    value={calStart}
                    onChange={(e) => setCalStart(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={requestScheduleEvent}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md whitespace-nowrap"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="border border-slate-200 rounded-md p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <FolderOpen className="w-4 h-4 text-blue-700" />
                    Drive &amp; Sheets
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={requestSaveReportDrive}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                    >
                      Save Report
                    </button>
                    <button
                      type="button"
                      onClick={requestExportSheet}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Export Sheet
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5 max-h-24 overflow-y-auto">
                  {files.length === 0 ? (
                    <p className="text-xs text-slate-500">No files created by SHIRVEX yet.</p>
                  ) : (
                    files.map((f) => (
                      <div key={f.id} className="flex items-center justify-between text-xs gap-2">
                        <span className="truncate text-slate-800">{f.name}</span>
                        {f.webViewLink && (
                          <a
                            href={f.webViewLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline shrink-0"
                          >
                            Open <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. GitHub Repository Connection */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-slate-800" />
              <h2 className="text-base font-semibold text-slate-900">GitHub (CTO Engineering Adapter)</h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {githubConnected
                ? `Connected as @${githubLogin}.`
                : githubConfigured
                  ? 'Ready to connect via popup authorization.'
                  : 'Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets to enable GitHub sync.'}
            </p>
          </div>
          {githubConnected ? (
            <button
              type="button"
              onClick={() => void handleDisconnectGitHub()}
              className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50"
            >
              Disconnect
            </button>
          ) : (
            <button
              type="button"
              disabled={githubConnecting}
              onClick={() => void handleConnectGitHub()}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
            >
              {githubConnecting ? 'Connecting...' : 'Connect GitHub'}
            </button>
          )}
        </div>

        {!githubConnected && (
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-[11px] text-slate-600">
            Callback URL for your GitHub OAuth app:{' '}
            <span className="font-mono text-slate-900">
              {typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback'}
            </span>
          </div>
        )}

        {githubRepos.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
            {githubRepos.map((repo) => (
              <div key={repo.id} className="py-2 flex items-center justify-between text-xs gap-2">
                <a
                  href={repo.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-blue-700 hover:underline truncate"
                >
                  {repo.name}
                </a>
                <span className="text-[11px] text-slate-500 whitespace-nowrap">
                  {repo.private ? 'Private' : 'Public'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Social Media & Marketing Analytics Hub */}
      <SocialAnalyticsPanel />

      {/* 4. Company Settings, Automatic Daily Routine Scheduler & Webhook */}
      <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Automatic Daily Scheduler &amp; Company Settings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Storage: <span className="font-medium text-slate-800">{isCloudSynced ? 'Cloud Sync (Authenticated)' : 'Local Preview'}</span>.
              Enabled routines auto-run once per day while the control center is open.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Workspace to $0
          </button>
        </div>

        {/* Auto Scheduler Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-md">
          {(['morning', 'daytime', 'evening'] as const).map((phase) => (
            <div key={phase} className="flex flex-col gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 capitalize">
                <input
                  type="checkbox"
                  checked={draft.scheduleEnabled[phase]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      scheduleEnabled: {
                        ...draft.scheduleEnabled,
                        [phase]: e.target.checked,
                      },
                    })
                  }
                />
                {phase} Routine
              </label>
              <input
                type="time"
                value={draft.scheduleTimes?.[phase] ?? (phase === 'morning' ? '09:00' : phase === 'daytime' ? '14:00' : '18:00')}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    scheduleTimes: {
                      morning: draft.scheduleTimes?.morning ?? '09:00',
                      daytime: draft.scheduleTimes?.daytime ?? '14:00',
                      evening: draft.scheduleTimes?.evening ?? '18:00',
                      [phase]: e.target.value,
                    },
                  })
                }
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white font-mono"
              />
              <span className="text-[10px] text-slate-500">
                Last auto-run: {settings.lastAutoRunDates?.[phase] || 'Never'}
              </span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">Company Name</label>
            <input
              value={draft.companyName}
              onChange={(e) => setDraft({ ...draft, companyName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">Founder Name</label>
            <input
              value={draft.founderName}
              onChange={(e) => setDraft({ ...draft, founderName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">Daily Revenue Target ($)</label>
            <input
              type="number"
              min={0}
              value={draft.dailyRevenueTarget}
              onChange={(e) =>
                setDraft({ ...draft, dailyRevenueTarget: Number(e.target.value) || 0 })
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">Monthly Budget Limit ($)</label>
            <input
              type="number"
              min={0}
              value={draft.monthlyBudgetLimit}
              onChange={(e) =>
                setDraft({ ...draft, monthlyBudgetLimit: Number(e.target.value) || 0 })
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md font-mono"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <label className="text-xs font-medium text-slate-700 block mb-1">
            External CRM / Analytics / Notification Webhook (HTTPS Only)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={draft.webhookUrl}
              onChange={(e) => setDraft({ ...draft, webhookUrl: e.target.value })}
              placeholder="https://hooks.your-domain.com/shirvex"
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <button
              type="button"
              disabled={testingWebhook}
              onClick={() => void handleTestWebhook()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {testingWebhook ? 'Testing...' : 'Test Webhook'}
            </button>
          </div>
          {webhookStatus && (
            <p className={`mt-1.5 text-xs ${webhookStatus.kind === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>
              {webhookStatus.text}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="text-xs text-emerald-700">{savedNotice}</span>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
          >
            Save Configuration
          </button>
        </div>
      </form>
    </div>
  );
}
