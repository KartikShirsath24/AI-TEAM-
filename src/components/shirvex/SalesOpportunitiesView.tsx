import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import type {
  BusinessOpportunity,
  LeadStage,
  SalesLead,
} from '../../types/shirvex';
import { formatCurrency } from '../../utils/shirvexLogic';

interface SalesOpportunitiesViewProps {
  opportunities: BusinessOpportunity[];
  leads: SalesLead[];
  onLeadStageChange: (leadId: string, nextStage: LeadStage) => void;
  onCreateLead: (draft: {
    companyName: string;
    contactName: string;
    industry: string;
    needSummary: string;
    estimatedDealValue: number;
  }) => void;
}

const STAGES: LeadStage[] = ['researched', 'contacted', 'negotiating', 'won', 'lost'];

export function SalesOpportunitiesView({
  opportunities,
  leads,
  onLeadStageChange,
  onCreateLead,
}: SalesOpportunitiesViewProps) {
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(leads[0]?.id ?? null);
  const [showAddLead, setShowAddLead] = useState(false);

  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [industry, setIndustry] = useState('');
  const [needSummary, setNeedSummary] = useState('');
  const [estimatedDealValue, setEstimatedDealValue] = useState('500');

  const selectedLead = leads.find((l) => l.id === selectedLeadId) ?? leads[0] ?? null;
  const openPipelineValue = leads
    .filter((l) => l.stage !== 'won' && l.stage !== 'lost')
    .reduce((acc, l) => acc + l.estimatedDealValue, 0);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !contactName.trim()) return;
    onCreateLead({
      companyName: companyName.trim(),
      contactName: contactName.trim(),
      industry: industry.trim() || 'General',
      needSummary: needSummary.trim(),
      estimatedDealValue: Math.max(0, Number(estimatedDealValue) || 0),
    });
    setCompanyName('');
    setContactName('');
    setIndustry('');
    setNeedSummary('');
    setEstimatedDealValue('500');
    setShowAddLead(false);
  };

  return (
    <div className="space-y-6">
      {/* AI Researcher Business Opportunities */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900">
            Business Opportunities ({opportunities.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Discovered and framed by the AI Researcher. Unvalidated hypotheses stay labeled clearly until verified.
          </p>
        </div>

        {opportunities.length === 0 ? (
          <div className="py-10 text-center px-6">
            <p className="text-xs font-medium text-slate-700">No opportunities researched yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Launch an objective from Overview so the AI Researcher gathers market opportunities.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {opportunities.map((opp) => (
              <div key={opp.id} className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-8">
                  <div className="text-[11px] text-slate-500 capitalize">
                    {opp.market} · {opp.confidence} confidence · {opp.status}
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-slate-900">{opp.title}</h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    {opp.problemStatement}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500">
                    Evidence: {opp.evidence}
                  </p>
                </div>
                <div className="lg:col-span-4 lg:text-right flex flex-col justify-center">
                  <div className="text-[11px] text-slate-500">Model &amp; Potential</div>
                  <div className="text-xs font-medium text-slate-900 mt-0.5">
                    {opp.recommendedModel}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">{opp.estimatedPotential}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* AI Sales Manager CRM Pipeline */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                CRM Sales Pipeline
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Open potential value:{' '}
                <span className="font-mono tabular-nums text-slate-800">
                  {formatCurrency(openPipelineValue)}
                </span>{' '}
                · Revenue is only recorded when you mark a lead Won.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddLead((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Lead
            </button>
          </div>

          {showAddLead && (
            <form onSubmit={handleSubmit} className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Company name"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                />
                <input
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Contact name / role"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                />
                <input
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="Industry"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                />
                <input
                  type="number"
                  min={0}
                  value={estimatedDealValue}
                  onChange={(e) => setEstimatedDealValue(e.target.value)}
                  placeholder="Estimated deal value ($)"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-mono"
                />
              </div>
              <input
                value={needSummary}
                onChange={(e) => setNeedSummary(e.target.value)}
                placeholder="Customer problem / opportunity summary"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddLead(false)}
                  className="px-3 py-1.5 text-xs text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md"
                >
                  Save Lead
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-4">Company</th>
                  <th className="py-3 px-3">Industry</th>
                  <th className="py-3 px-3">Stage</th>
                  <th className="py-3 px-4 text-right">Est. Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {leads.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 px-4 text-center text-slate-500">
                      No CRM leads tracked yet. Launch an objective or add a lead manually.
                    </td>
                  </tr>
                ) : (
                  leads.map((lead) => (
                    <tr
                      key={lead.id}
                      onClick={() => setSelectedLeadId(lead.id)}
                      className={`cursor-pointer ${selectedLead?.id === lead.id ? 'bg-blue-50/50' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{lead.companyName}</div>
                        <div className="text-[11px] text-slate-500">{lead.contactName}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-600">{lead.industry}</td>
                      <td className="py-3 px-3 capitalize text-slate-700">{lead.stage}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatCurrency(lead.estimatedDealValue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5">
          {selectedLead ? (
            <div className="space-y-4">
              <div>
                <div className="text-[11px] text-slate-500 capitalize">
                  {selectedLead.industry} · {selectedLead.stage}
                </div>
                <h3 className="mt-1 text-base font-semibold text-slate-900">
                  {selectedLead.companyName}
                </h3>
                <p className="text-xs text-slate-600 mt-1">{selectedLead.needSummary}</p>
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-500 block mb-1">
                  Pipeline Stage (Founder-Controlled Close)
                </label>
                <select
                  value={selectedLead.stage}
                  disabled={selectedLead.stage === 'won' || selectedLead.stage === 'lost'}
                  onChange={(e) => onLeadStageChange(selectedLead.id, e.target.value as LeadStage)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white capitalize disabled:opacity-60"
                >
                  {STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st === 'won' ? 'Won (records revenue)' : st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-500 mb-1">
                  Sales Pitch Draft
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 whitespace-pre-wrap">
                  {selectedLead.pitchDraft || 'No pitch draft yet.'}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-500 mb-1">
                  Outreach Email Draft (Not Sent)
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 whitespace-pre-wrap max-h-[180px] overflow-y-auto">
                  {selectedLead.emailDraft || 'No email draft yet.'}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center">
              <p className="text-xs font-medium text-slate-700">Select a lead to inspect</p>
              <p className="mt-1 text-xs text-slate-500">
                Review AI-drafted pitches and email templates before approving outreach.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
