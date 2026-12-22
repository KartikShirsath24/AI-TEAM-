import { useState, type FormEvent } from 'react';
import { Plus, Search, Trash2, Wand2, X } from 'lucide-react';
import type { AgentProfile, CrmLead, LeadStage } from '../types';
import {
  calculatePipelineSummary,
  formatCurrency,
  validateLeadInput,
} from '../utils/metrics';

interface CrmViewProps {
  leads: CrmLead[];
  agents: AgentProfile[];
  onCreateLead: (lead: {
    companyName: string;
    contactName: string;
    industry: string;
    serviceType: string;
    dealValue: number;
    assignedAgentId: string;
    notes: string;
  }) => Promise<void>;
  onStageChange: (lead: CrmLead, nextStage: LeadStage) => Promise<void>;
  onGenerateOutreach: (lead: CrmLead) => Promise<void>;
  onDeleteLead: (id: string) => Promise<void>;
  generatingId: string | null;
}

const STAGES: Array<{ value: LeadStage | 'all'; label: string }> = [
  { value: 'all', label: 'All Stages' },
  { value: 'researched', label: 'Researched' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'negotiating', label: 'Negotiating' },
  { value: 'won', label: 'Closed Won' },
  { value: 'lost', label: 'Lost' },
];

export function CrmView({
  leads,
  agents,
  onCreateLead,
  onStageChange,
  onGenerateOutreach,
  onDeleteLead,
  generatingId,
}: CrmViewProps) {
  const [stageFilter, setStageFilter] = useState<LeadStage | 'all'>('all');
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(
    leads[0]?.id ?? null,
  );

  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [industry, setIndustry] = useState('Civil Engineering');
  const [serviceType, setServiceType] = useState('3D BIM Model (LOD-350)');
  const [dealValue, setDealValue] = useState('1200');
  const [assignedAgentId, setAssignedAgentId] = useState(
    agents.find((a) => a.name === 'OutreachX')?.id ?? agents[0]?.id ?? 'agent-outreachx',
  );
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const summary = calculatePipelineSummary(leads);

  const filtered = leads.filter((lead) => {
    const matchesStage = stageFilter === 'all' || lead.stage === stageFilter;
    const needle = query.trim().toLowerCase();
    const matchesQuery =
      !needle ||
      lead.companyName.toLowerCase().includes(needle) ||
      lead.contactName.toLowerCase().includes(needle) ||
      lead.industry.toLowerCase().includes(needle) ||
      lead.serviceType.toLowerCase().includes(needle);
    return matchesStage && matchesQuery;
  });

  const selectedLead =
    leads.find((l) => l.id === selectedLeadId) ?? filtered[0] ?? null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const numericVal = Number(dealValue);
    const validationError = validateLeadInput({
      companyName,
      contactName,
      industry,
      serviceType,
      dealValue: numericVal,
      notes,
    });
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await onCreateLead({
        companyName: companyName.trim(),
        contactName: contactName.trim(),
        industry: industry.trim(),
        serviceType: serviceType.trim(),
        dealValue: numericVal,
        assignedAgentId,
        notes: notes.trim(),
      });
      setCompanyName('');
      setContactName('');
      setDealValue('1200');
      setNotes('');
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Compact Pipeline Summary Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500">Open Pipeline</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {formatCurrency(summary.totalOpenValue)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Closed Won</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-emerald-700">
            {formatCurrency(summary.wonValue)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Active Leads</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {summary.activeCount}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Win Rate</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {summary.winRate}%
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {STAGES.map((st) => (
              <button
                key={st.value}
                type="button"
                onClick={() => setStageFilter(st.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  stageFilter === st.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search CRM leads"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search company or service..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none w-56"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Lead</span>
        </button>
      </div>

      {/* Table + Side Drawer Detail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[620px]">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Company &amp; Contact</th>
                <th className="py-3 px-4">Service &amp; Industry</th>
                <th className="py-3 px-4 text-right">Value</th>
                <th className="py-3 px-4">Stage</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-4 text-center text-sm text-slate-500">
                    No leads match your current filter. Click &ldquo;Add Lead&rdquo; to create one.
                  </td>
                </tr>
              ) : (
                filtered.map((lead) => {
                  const locked = lead.stage === 'won' || lead.stage === 'lost';
                  return (
                    <tr
                      key={lead.id}
                      className={`hover:bg-slate-50/70 transition-colors ${
                        selectedLead?.id === lead.id ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedLeadId(lead.id)}
                          className="text-left focus-visible:outline-2 focus-visible:outline-blue-700 rounded-sm"
                        >
                          <div className="font-medium text-slate-900">
                            {lead.companyName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {lead.contactName}
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-medium text-slate-800">
                          {lead.serviceType}
                        </div>
                        <div className="text-xs text-slate-500">
                          {lead.industry}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatCurrency(lead.dealValue)}
                      </td>
                      <td className="py-3 px-4">
                        {locked ? (
                          <span
                            className={`text-xs font-medium capitalize ${
                              lead.stage === 'won'
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {lead.stage === 'won' ? 'Closed Won' : 'Lost'}
                          </span>
                        ) : (
                          <select
                            aria-label={`Change stage for ${lead.companyName}`}
                            value={lead.stage}
                            onChange={(e) =>
                              void onStageChange(lead, e.target.value as LeadStage)
                            }
                            className="px-2 py-1 text-xs border border-slate-200 rounded bg-white text-slate-800 focus:border-blue-700 focus:outline-none"
                          >
                            <option value="researched">Researched</option>
                            <option value="contacted">Contacted</option>
                            <option value="negotiating">Negotiating</option>
                            <option value="won">Close Won (+Revenue)</option>
                            <option value="lost">Mark Lost</option>
                          </select>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={generatingId === lead.id || locked}
                            onClick={() => void onGenerateOutreach(lead)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 border border-blue-200 rounded hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap"
                          >
                            <Wand2 className="w-3 h-3" />
                            <span>
                              {generatingId === lead.id ? 'Drafting...' : 'Draft pitch'}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${lead.companyName}`}
                            onClick={() => void onDeleteLead(lead.id)}
                            className="p-1.5 text-slate-400 hover:text-red-700 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Selected Lead Inspector */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5">
          {selectedLead ? (
            <div className="space-y-4">
              <div>
                <div className="text-xs text-slate-500">
                  {selectedLead.industry} · {formatCurrency(selectedLead.dealValue)}
                </div>
                <h3 className="mt-1 text-base font-semibold text-slate-900">
                  {selectedLead.companyName}
                </h3>
                <div className="text-xs text-slate-600">
                  {selectedLead.contactName} — {selectedLead.serviceType}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100">
                <div className="text-xs font-medium text-slate-500 mb-1.5">
                  Outreach &amp; Proposal Draft
                </div>
                {selectedLead.outreachDraft ? (
                  <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-wrap bg-slate-50 border border-slate-200 rounded-md p-3">
                    {selectedLead.outreachDraft}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    No outreach draft yet. Click &ldquo;Draft pitch&rdquo; to
                    have OutreachX and Closer write a tailored proposal.
                  </p>
                )}
              </div>

              {selectedLead.notes && (
                <div className="pt-3 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-500 mb-1">
                    Pipeline Notes
                  </div>
                  <p className="text-xs text-slate-600">{selectedLead.notes}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="py-6 text-center">
              <p className="text-sm font-medium text-slate-900">
                Select a lead to inspect
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Click any company name in the table to view AI-generated
                outreach drafts and pipeline notes.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Add Lead Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-lead-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 id="add-lead-title" className="text-lg font-semibold text-slate-900">
                Add CRM Lead
              </h2>
              <button
                type="button"
                aria-label="Close add lead modal"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="lead-company" className="block text-xs font-medium text-slate-700 mb-1">
                    Company Name
                  </label>
                  <input
                    id="lead-company"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Pacific Bridge Consultants"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="lead-contact" className="block text-xs font-medium text-slate-700 mb-1">
                    Contact Name
                  </label>
                  <input
                    id="lead-contact"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Elena Vance"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="lead-industry" className="block text-xs font-medium text-slate-700 mb-1">
                    Industry
                  </label>
                  <input
                    id="lead-industry"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="lead-value" className="block text-xs font-medium text-slate-700 mb-1">
                    Deal Value (USD)
                  </label>
                  <input
                    id="lead-value"
                    type="number"
                    min="0"
                    step="0.01"
                    value={dealValue}
                    onChange={(e) => setDealValue(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md font-mono tabular-nums focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="lead-service" className="block text-xs font-medium text-slate-700 mb-1">
                    Service Offering
                  </label>
                  <input
                    id="lead-service"
                    value={serviceType}
                    onChange={(e) => setServiceType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="lead-agent" className="block text-xs font-medium text-slate-700 mb-1">
                    Assigned Agent
                  </label>
                  <select
                    id="lead-agent"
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
              </div>

              <div>
                <label htmlFor="lead-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  id="lead-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional scope or bid context..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-blue-700 focus:outline-none resize-none"
                />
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
                  {submitting ? 'Saving...' : 'Save Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
