import { useState, type FormEvent } from 'react';
import { Download, Plus } from 'lucide-react';
import type { FinanceEntry, FinanceEntryType } from '../../types/shirvex';
import {
  buildCsv,
  calculateFinancialSummary,
  formatCurrency,
  getTodayIsoDate,
} from '../../utils/shirvexLogic';

interface FinanceViewProps {
  entries: FinanceEntry[];
  monthlyBudgetLimit: number;
  dailyRevenueTarget: number;
  onAddEntry: (entry: Omit<FinanceEntry, 'id' | 'createdAt'>) => void;
}

export function FinanceView({
  entries,
  monthlyBudgetLimit,
  dailyRevenueTarget,
  onAddEntry,
}: FinanceViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [type, setType] = useState<FinanceEntryType>('expense');
  const [source, setSource] = useState('');
  const [category, setCategory] = useState('Operations');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');

  const summary = calculateFinancialSummary(entries);
  const budgetUsedPct =
    monthlyBudgetLimit > 0
      ? Math.min(100, Math.round((summary.totalExpenses / monthlyBudgetLimit) * 100))
      : 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!source.trim() || !Number.isFinite(numeric) || numeric <= 0) return;
    onAddEntry({
      type,
      source: source.trim(),
      category: category.trim() || 'General',
      amount: Math.round(numeric * 100) / 100,
      description: description.trim() || `${type === 'revenue' ? 'Income' : 'Expense'} recorded by founder`,
      recordedDate: getTodayIsoDate(),
    });
    setSource('');
    setAmount('');
    setDescription('');
    setShowForm(false);
  };

  const handleExportCsv = () => {
    const csv = buildCsv(
      ['Date', 'Type', 'Source', 'Category', 'Amount', 'Description'],
      entries.map((e) => [e.recordedDate, e.type, e.source, e.category, e.amount, e.description]),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shirvex-finance-${getTodayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Total Verified Revenue</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatCurrency(summary.totalRevenue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Today: {formatCurrency(summary.todayRevenue)} / {formatCurrency(dailyRevenueTarget)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Total Verified Expenses</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatCurrency(summary.totalExpenses)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {budgetUsedPct}% of {formatCurrency(monthlyBudgetLimit)} budget
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Net Profit</div>
          <div className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${summary.netProfit < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            {formatCurrency(summary.netProfit)}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            Margin: {summary.marginPercent}%
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Ledger Entries</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {entries.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Actuals only · zero fake revenue</div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              CFO Financial Ledger
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Record confirmed revenue or approved expenses. Agents cannot spend money or log fake cash.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={entries.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Entry
            </button>
          </div>
        </div>

        {showForm && (
          <form onSubmit={handleSubmit} className="p-4 bg-slate-50 border-b border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as FinanceEntryType)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="revenue">Revenue (Income)</option>
                <option value="expense">Expense (Cost)</option>
              </select>
              <input
                required
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Client or Vendor"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              />
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Category (e.g., Hosting, Services)"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              />
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount ($)"
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white font-mono"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes / invoice reference"
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-3 py-1.5 text-xs text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md"
                >
                  Save Entry
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-medium text-slate-500">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Source</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Description</th>
                <th className="py-3 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-4 text-center text-slate-500">
                    Ledger is clean at $0. Record verified revenue/expenses or close a Won CRM deal.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {entry.recordedDate}
                    </td>
                    <td className="py-3 px-3 capitalize font-medium whitespace-nowrap">
                      <span className={entry.type === 'revenue' ? 'text-emerald-700' : 'text-red-700'}>
                        {entry.type}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900">{entry.source}</td>
                    <td className="py-3 px-3 text-slate-600">{entry.category}</td>
                    <td className="py-3 px-3 text-slate-600">{entry.description}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {entry.type === 'revenue' ? '+' : '-'}
                      {formatCurrency(entry.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
