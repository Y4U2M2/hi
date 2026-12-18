import { CartesianGrid, type LegendPayload, type TooltipContentProps } from 'recharts';

export interface BarSeries {
  key: string;
  color: string;
}

export const barAxisTick = { fontSize: 10, fill: 'rgba(255,255,255,0.5)' };

export function barFill(prefix: string, key: string) {
  return `url(#${prefix}-${key})`;
}

export function barActiveProps(prefix: string) {
  return { filter: `url(#${prefix}-glow)` };
}

export function BarChartDefs({ prefix, series }: { prefix: string; series: BarSeries[] }) {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <filter id={`${prefix}-glow`} x="-40%" y="-20%" width="180%" height="140%">
          <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#e9d5ff" floodOpacity="0.5" />
        </filter>
        {series.map(({ key, color }) => (
          <linearGradient key={key} id={`${prefix}-${key}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={1} />
            <stop offset="100%" stopColor={color} stopOpacity={0.45} />
          </linearGradient>
        ))}
      </defs>
    </svg>
  );
}

export function BarChartGrid() {
  return <CartesianGrid vertical={false} strokeDasharray="3 6" stroke="rgba(255,255,255,0.07)" />;
}

function formatValue(value: unknown) {
  if (typeof value === 'number') return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return value == null ? '-' : String(value);
}

export function BarChartTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[180px] rounded-xl border border-violet-300/20 bg-[#070b14]/95 px-4 py-3 shadow-[0_18px_40px_rgba(0,0,0,0.5)] backdrop-blur-md">
      {label != null && (
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-violet-200/80">{label}</p>
      )}
      <ul className="space-y-1.5">
        {payload.map((entry) => (
          <li key={entry.name} className="flex items-center gap-2.5 text-xs">
            <span className="h-2 w-2 rounded-full" style={{ background: entry.color }} />
            <span className="text-white/65">{entry.name}</span>
            <span className="ml-auto pl-4 font-semibold tabular-nums text-white">{formatValue(entry.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BarChartLegend({ payload }: { payload?: readonly LegendPayload[] }) {
  return (
    <ul className="mt-3 flex flex-wrap justify-center gap-2">
      {payload?.map((entry) => (
        <li
          key={entry.value}
          className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] text-white/75"
        >
          <span className="h-2 w-2 rounded-full" style={{ background: entry.color }} />
          {entry.value}
        </li>
      ))}
    </ul>
  );
}
