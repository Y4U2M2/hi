export type SimMode = 'baseline' | 'marl' | 'mpc';

export const MODE_DETAILS: Record<SimMode, { label: string; description: string; text: string; dot: string }> = {
  baseline: {
    label: 'Baseline',
    description: 'rule-based scheduling',
    text: 'text-orange-300',
    dot: 'bg-orange-400',
  },
  marl: {
    label: 'MARL',
    description: 'learned multi-agent policies',
    text: 'text-violet-200',
    dot: 'bg-violet-300',
  },
  mpc: {
    label: 'MPC',
    description: 'model-predictive optimizer',
    text: 'text-violet-300',
    dot: 'bg-violet-400',
  },
};

export function ModeIndicator({ mode, marlModel }: { mode: SimMode; marlModel?: { coveredTypes: string[] } | null }) {
  const details = MODE_DETAILS[mode];
  const trained = mode === 'marl' && marlModel && marlModel.coveredTypes.length > 0;
  return (
    <div className="glass-card px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className={`w-2 h-2 rounded-full ${details.dot}`} />
      <span className={`text-sm font-medium ${details.text}`}>Showing {details.label}</span>
      <span className="text-xs text-white/45">{details.description}</span>
      {mode === 'marl' && trained && (
        <span className="ml-auto text-[11px] px-2 py-0.5 rounded-full border border-emerald-300/30 bg-emerald-300/10 text-emerald-200">
          Trained Model · {marlModel!.coveredTypes.length} type{marlModel!.coveredTypes.length === 1 ? '' : 's'}
        </span>
      )}
      {mode === 'marl' && (!marlModel || marlModel.coveredTypes.length === 0) && (
        <span className="ml-auto text-[11px] px-2 py-0.5 rounded-full border border-white/15 bg-white/[0.04] text-white/55">
          Built-in Rules
        </span>
      )}
    </div>
  );
}
