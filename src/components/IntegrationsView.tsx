import { useState, type FormEvent } from 'react';
import { Download, RotateCcw, Send } from 'lucide-react';
import { dispatchWebhookTest } from '../lib/apiClient';
import type { AutomationMode, SwarmState, WorkspaceProfile } from '../types';
import { buildCsv, isValidWebhookUrl } from '../utils/metrics';

interface IntegrationsViewProps {
  state: SwarmState;
  isDemoMode: boolean;
  onSaveSettings: (
    updates: Pick<
      WorkspaceProfile,
      'companyName' | 'dailyRevenueTarget' | 'automationMode' | 'webhookUrl'
    >,
  ) => Promise<void>;
  onResetDemo: () => void;
}

function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function IntegrationsView({
  state,
  isDemoMode,
  onSaveSettings,
  onResetDemo,
}: IntegrationsViewProps) {
  const [companyName, setCompanyName] = useState(state.workspace.companyName);
  const [dailyTarget, setDailyTarget] = useState(
    String(state.workspace.dailyRevenueTarget),
  );
  const [automationMode, setAutomationMode] = useState<AutomationMode>(
    state.workspace.automationMode,
  );
  const [webhookUrl, setWebhookUrl] = useState(state.workspace.webhookUrl);
  const [saving, setSaving] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const [settingsErr, setSettingsErr] = useState<string | null>(null);

  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const numericTarget = Number(dailyTarget);
    if (!companyName.trim()) {
      setSettingsErr('Company name is required.');
      return;
    }
    if (!Number.isFinite(numericTarget) || numericTarget <= 0) {
      setSettingsErr('Daily revenue target must be greater than $0.');
      return;
    }
    if (!isValidWebhookUrl(webhookUrl)) {
      setSettingsErr(
        'Webhook URL must be empty or a valid public HTTPS endpoint.',
      );
      return;
    }
    setSaving(true);
    setSettingsErr(null);
    setSettingsMsg(null);
    try {
      await onSaveSettings({
        companyName: companyName.trim(),
        dailyRevenueTarget: numericTarget,
        automationMode,
        webhookUrl: webhookUrl.trim(),
      });
      setSettingsMsg('Workspace settings saved.');
    } catch (err) {
      setSettingsErr(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    if (!webhookUrl.trim() || !isValidWebhookUrl(webhookUrl)) {
      setPingResult('Enter a valid public HTTPS webhook URL before testing.');
      return;
    }
    setPinging(true);
    setPingResult(null);
    try {
      const res = await dispatchWebhookTest({
        url: webhookUrl.trim(),
        payload: {
          source: 'AWE Command',
          event: 'crm_sync_test',
          company: state.workspace.companyName,
          leadsCount: state.leads.length,
          campaignsCount: state.campaigns.length,
          timestamp: new Date().toISOString(),
        },
      });
      setPingResult(
        `Webhook responded HTTP ${res.status} (${res.statusText || (res.ok ? 'OK' : 'Error')}).`,
      );
    } catch (err) {
      setPingResult(
        err instanceof Error ? err.message : 'Webhook test failed.',
      );
    } finally {
      setPinging(false);
    }
  };

  const exportLeadsCsv = () => {
    const csv = buildCsv(
      ['Company', 'Contact', 'Industry', 'Service', 'ValueUSD', 'Stage', 'Notes'],
      state.leads.map((l) => [
        l.companyName,
        l.contactName,
        l.industry,
        l.serviceType,
        l.dealValue,
        l.stage,
        l.notes,
      ]),
    );
    downloadCsvFile('awe-crm-leads.csv', csv);
  };

  const exportRevenueCsv = () => {
    const csv = buildCsv(
      ['Date', 'Source', 'Category', 'AmountUSD', 'Description'],
      state.revenue.map((r) => [
        r.recordedDate,
        r.source,
        r.category,
        r.amount,
        r.description,
      ]),
    );
    downloadCsvFile('awe-revenue-ledger.csv', csv);
  };

  const exportCampaignsCsv = () => {
    const csv = buildCsv(
      ['Title', 'Creator', 'Platform', 'CPM', 'Views', 'EstPayoutUSD', 'Status'],
      state.campaigns.map((c) => [
        c.title,
        c.creatorName,
        c.platform,
        c.cpmRate,
        c.views,
        c.estimatedPayout,
        c.status,
      ]),
    );
    downloadCsvFile('awe-content-campaigns.csv', csv);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Workspace &amp; CRM Sync Settings
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Configure your daily profitability target, swarm operating mode, and
            external webhook endpoint (HubSpot, Zapier, Make, or custom CRM).
          </p>
        </div>

        <div>
          <label htmlFor="ws-company" className="block text-xs font-medium text-slate-700 mb-1">
            Company Name
          </label>
          <input
            id="ws-company"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ws-target" className="block text-xs font-medium text-slate-700 mb-1">
              Daily Revenue Target (USD)
            </label>
            <input
              id="ws-target"
              type="number"
              min="1"
              step="1"
              value={dailyTarget}
              onChange={(e) => setDailyTarget(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="ws-mode" className="block text-xs font-medium text-slate-700 mb-1">
              Swarm Execution Mode
            </label>
            <select
              id="ws-mode"
              value={automationMode}
              onChange={(e) =>
                setAutomationMode(e.target.value as AutomationMode)
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:border-blue-700 focus:outline-none"
            >
              <option value="manual">Manual Approval</option>
              <option value="assisted">Assisted (Sentinel QA)</option>
              <option value="autonomous">Autonomous Routing</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="ws-webhook" className="block text-xs font-medium text-slate-700 mb-1">
            External CRM / Analytics Webhook (HTTPS)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="ws-webhook"
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.zapier.com/hooks/catch/..."
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
            />
            <button
              type="button"
              disabled={pinging}
              onClick={() => void handleTestWebhook()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{pinging ? 'Testing...' : 'Send Ping'}</span>
            </button>
          </div>
          {pingResult && (
            <p className="mt-1.5 text-xs text-slate-600">{pingResult}</p>
          )}
        </div>

        {settingsErr && <p className="text-xs text-red-700">{settingsErr}</p>}
        {settingsMsg && (
          <p className="text-xs text-emerald-700 font-medium">{settingsMsg}</p>
        )}

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-60 transition-colors"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              CRM &amp; Analytics CSV Exports
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Export clean snapshots ready for HubSpot, Salesforce, Google
              Sheets, or BI dashboards.
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  CRM Pipeline Leads
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  {state.leads.length} records
                </div>
              </div>
              <button
                type="button"
                onClick={exportLeadsCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV</span>
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Daily Revenue Ledger
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  {state.revenue.length} entries
                </div>
              </div>
              <button
                type="button"
                onClick={exportRevenueCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV</span>
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Content Reward Campaigns
                </div>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  {state.campaigns.length} campaigns
                </div>
              </div>
              <button
                type="button"
                onClick={exportCampaignsCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV</span>
              </button>
            </div>
          </div>
        </div>

        {isDemoMode && (
          <div className="bg-white border border-slate-200 rounded-lg p-6">
            <h3 className="text-sm font-semibold text-slate-900">
              Local Preview Storage
            </h3>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Changes are saved locally in your browser. Sign in with Google to
              sync with cloud storage, or clear all records back to a clean $0
              starting state below.
            </p>
            <button
              type="button"
              onClick={onResetDemo}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Workspace to $0</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
