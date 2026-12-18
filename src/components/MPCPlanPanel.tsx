import { useMemo } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { type MPCPlan, planHourlySeries } from '@/agents/mpc';

interface MPCPlanPanelProps {
  plan: MPCPlan | null;
  mode: 'baseline' | 'marl' | 'mpc';
}

function formatHour(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function MPCPlanPanel({ plan, mode }: MPCPlanPanelProps) {
  const series = useMemo(() => (plan ? planHourlySeries(plan) : []), [plan]);

  if (mode !== 'mpc') {
    return (
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/90">Optimizer plan</h3>
        <p className="mt-2 text-sm text-white/55">Switch to MPC mode to see the optimizer's 12-hour plan.</p>
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/90">Optimizer plan</h3>
        <p className="mt-2 text-sm text-white/55">
          No optimal plan is available yet, so buildings are following the simple fallback rule for this step.
        </p>
      </div>
    );
  }

  const stats = [
    { label: 'Projected cost', value: `$${plan.totalProjectedCost.toFixed(2)}` },
    { label: 'Projected grid import', value: `${plan.totalProjectedGridImport.toFixed(1)} kWh` },
    { label: 'Projected CO2', value: `${plan.totalProjectedCO2.toFixed(1)} kg` },
    { label: 'Peak grid draw', value: `${plan.peakGridDemand.toFixed(1)} kW` },
  ];

  return (
    <div className="glass-card p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium text-white/90">Optimizer plan: next {plan.horizonHours} hours</h3>
          <p className="text-xs text-white/45">Planned grid buying and selling for the whole campus, re-optimized every 15 minutes</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-white/[0.08] bg-white/[0.04] p-3">
            <div className="text-[11px] text-white/45">{s.label}</div>
            <div className="text-sm font-semibold text-white/90">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="mt-4 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
            <XAxis dataKey="hour" tickFormatter={formatHour} stroke="rgba(255,255,255,0.45)" fontSize={11} />
            <YAxis stroke="rgba(255,255,255,0.45)" fontSize={11} unit=" kW" />
            <Tooltip
              labelFormatter={(value) => formatHour(Number(value))}
              formatter={(value, name) => [`${Number(value).toFixed(1)} kW`, String(name)]}
              contentStyle={{ background: '#080c16', border: '1px solid rgba(196,181,253,0.2)', borderRadius: 8 }}
            />
            <Legend />
            <Line type="monotone" dataKey="gridImport" name="Grid buying" stroke="#f59e0b" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="gridExport" name="Grid selling" stroke="#a78bfa" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="solar" name="Solar forecast" stroke="#38bdf8" dot={false} strokeDasharray="4 4" />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
