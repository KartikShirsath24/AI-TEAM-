import { useState } from 'react';
import { formatCurrency } from '../utils/metrics';

interface Datum {
  date: string;
  label: string;
  amount: number;
}

interface RevenueChartProps {
  data: Datum[];
  target: number;
}

export function RevenueChart({ data, target }: RevenueChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const maxData = Math.max(...data.map((d) => d.amount), target, 100);
  const chartMax = Math.ceil((maxData * 1.18) / 25) * 25;
  const targetBottomPct = Math.min(100, Math.max(0, (target / chartMax) * 100));

  return (
    <div className="w-full pt-3" aria-label="7-day revenue versus daily target chart">
      {/* Shared coordinate track for both bars and target line */}
      <div className="relative h-[148px] w-full flex items-end justify-between gap-2 sm:gap-4 border-b border-slate-200">
        {/* Target reference line shares exact 0..100% height coordinate with bars */}
        <div
          className="absolute inset-x-0 border-t border-dashed border-amber-600/80 pointer-events-none z-10"
          style={{ bottom: `${targetBottomPct}%` }}
        >
          <span className="absolute left-0 -top-5 text-[11px] font-mono tabular-nums font-medium text-amber-700 bg-white/95 pr-1.5">
            Target {formatCurrency(target)}
          </span>
        </div>

        {data.map((item, idx) => {
          const barPct = item.amount > 0 ? Math.max(4, (item.amount / chartMax) * 100) : 2;
          const met = item.amount >= target;
          const isHovered = hoveredIndex === idx;
          return (
            <button
              key={item.date}
              type="button"
              onMouseEnter={() => setHoveredIndex(idx)}
              onMouseLeave={() => setHoveredIndex(null)}
              onFocus={() => setHoveredIndex(idx)}
              onBlur={() => setHoveredIndex(null)}
              aria-label={`${item.label}: ${formatCurrency(item.amount)}`}
              className="relative flex-1 h-full flex flex-col items-center justify-end group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 rounded-sm"
            >
              <div
                className="w-full max-w-[44px] relative flex flex-col items-center justify-end"
                style={{ height: `${barPct}%` }}
              >
                <span
                  className={`absolute -top-5 text-[11px] font-mono tabular-nums whitespace-nowrap transition-opacity ${
                    isHovered
                      ? 'opacity-100 text-slate-900 font-semibold'
                      : 'opacity-80 text-slate-500'
                  }`}
                >
                  {item.amount > 0 ? formatCurrency(item.amount) : '$0'}
                </span>
                <div
                  className={`w-full h-full rounded-t-[3px] transition-colors duration-150 ${
                    met
                      ? 'bg-blue-700 group-hover:bg-blue-800'
                      : item.amount > 0
                        ? 'bg-slate-400 group-hover:bg-slate-600'
                        : 'bg-slate-200'
                  }`}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* X-axis date labels aligned directly beneath bars */}
      <div className="mt-2.5 flex items-center justify-between gap-2 sm:gap-4">
        {data.map((item) => (
          <span
            key={`label-${item.date}`}
            className="flex-1 text-center text-[11px] font-mono text-slate-500 whitespace-nowrap"
          >
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
