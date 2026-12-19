import { Database } from 'lucide-react';
import { DATA_PROVENANCE } from '@/simulation/realData';

/** Small pill naming the real-world data a page's numbers are built on. */
export function DataSourceBadge({ variant = 'demand' }: { variant?: 'demand' | 'solar' | 'full' }) {
  const label =
    variant === 'demand'
      ? DATA_PROVENANCE.demand.label
      : variant === 'solar'
        ? DATA_PROVENANCE.solar.label
        : `${DATA_PROVENANCE.demand.label} · ${DATA_PROVENANCE.solar.label}`;
  return (
    <span
      title={`Demand: ${DATA_PROVENANCE.demand.citation}${DATA_PROVENANCE.solar.citation ? ` — Solar: ${DATA_PROVENANCE.solar.citation}` : ''}`}
      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/[0.07] px-2.5 py-1 text-[10px] font-medium text-emerald-200/90"
    >
      <Database className="h-3 w-3" strokeWidth={1.8} />
      {label}
    </span>
  );
}
