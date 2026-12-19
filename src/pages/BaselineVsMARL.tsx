import { GitCompare, TrendingDown, TrendingUp, ArrowRight, Trophy, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SimulationEngine } from '@/simulation/engine';
import { showToast } from '@/components/Toast';
import { saveComparison, buildDataSources } from '@/lib/persistence';
import { DataSourceBadge } from '@/components/DataSourceBadge';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  Legend,
} from 'recharts';
import { BarChartDefs, BarChartGrid, BarChartLegend, BarChartTooltip, barActiveProps, barAxisTick, barFill } from '@/components/BarChartKit';

export function BaselineVsMARL({ engine }: { engine: SimulationEngine }) {
  const [hasRun, setHasRun] = useState(false);
  const [running, setRunning] = useState(false);

  const baselineMetrics = engine.baselineMetrics;
  const marlMetrics = engine.marlMetrics;
  const mpcMetrics = engine.mpcMetrics;

  const hourlyData = useMemo(() => engine.baselineHistory.map((step, i) => ({
    time: step.timestamp,
    baseline: step.totalGridImport,
    marl: engine.marlHistory[i]?.totalGridImport ?? 0,
    mpc: engine.mpcHistory[i]?.totalGridImport ?? 0,
  })), [engine, hasRun]);

  const runComparison = () => {
    setRunning(true);
    setHasRun(false);
    setTimeout(() => {
      engine.runComparison();
      setHasRun(true);
      setRunning(false);
      showToast('24-hour comparison complete', 'success');
      if (engine.baselineMetrics && engine.marlMetrics && engine.mpcMetrics) {
        saveComparison(
          `Comparison · ${new Date().toLocaleString()}`,
          engine.config,
          engine.baselineMetrics,
          engine.marlMetrics,
          engine.mpcMetrics,
          buildDataSources(engine.config, engine.solarLocation)
        );
      }
    }, 100);
  };

  if (!hasRun || !baselineMetrics || !marlMetrics || !mpcMetrics) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center">
        <GitCompare className="w-12 h-12 text-white/30 mb-4" />
        <h2 className="text-xl text-white/80 mb-2">Baseline vs MARL Comparison</h2>
        <p className="text-sm text-white/45 max-w-md mb-6">
          Run a full 24-hour simulation under all three policies to compare independent baseline,
          the trained multi-agent RL model, and Model Predictive Control with 12-hour lookahead.
        </p>
        <button
          onClick={runComparison}
          disabled={running}
          className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-violet-500/20 to-violet-500/20 border border-violet-400/30 text-violet-200 font-medium hover:from-violet-500/30 hover:to-violet-500/30 transition-all disabled:opacity-50"
        >
          {running ? (
            <>
              <div className="w-4 h-4 border-2 border-violet-300 border-t-transparent rounded-full animate-spin" />
              Running 24h simulation...
            </>
          ) : (
            <>
              <Trophy className="w-4 h-4" />
              Run 24-Hour Comparison
            </>
          )}
        </button>
      </div>
    );
  }

  const m1 = baselineMetrics;
  const m2 = marlMetrics;
  const m3 = mpcMetrics;

  const comparisonData = [
    { metric: 'Grid Import (kWh)', baseline: m1.totalGridImport, marl: m2.totalGridImport, mpc: m3.totalGridImport, lower: true },
    { metric: 'Solar Utilized (kWh)', baseline: m1.totalSolarUtilized, marl: m2.totalSolarUtilized, mpc: m3.totalSolarUtilized, lower: false },
    { metric: 'Solar Curtail. (kWh)', baseline: m1.totalSolarCurtailed, marl: m2.totalSolarCurtailed, mpc: m3.totalSolarCurtailed, lower: true },
    { metric: 'Energy Cost ($)', baseline: m1.totalCost, marl: m2.totalCost, mpc: m3.totalCost, lower: true },
    { metric: 'Peak Grid (kW)', baseline: m1.peakGridDemand, marl: m2.peakGridDemand, mpc: m3.peakGridDemand, lower: true },
    { metric: 'Energy Shared (kWh)', baseline: m1.totalEnergyShared, marl: m2.totalEnergyShared, mpc: m3.totalEnergyShared, lower: false },
    { metric: 'CO₂ (kg)', baseline: m1.totalCO2, marl: m2.totalCO2, mpc: m3.totalCO2, lower: true },
  ];

  const kpiCards = [
    {
      label: 'Grid Import Reduction',
      baseline: m1.totalGridImport,
      marl: m2.totalGridImport,
      mpc: m3.totalGridImport,
      unit: 'kWh',
      lowerIsBetter: true,
    },
    {
      label: 'Cost Savings',
      baseline: m1.totalCost,
      marl: m2.totalCost,
      mpc: m3.totalCost,
      unit: '$',
      lowerIsBetter: true,
    },
    {
      label: 'Solar Utilization',
      baseline: m1.solarUtilization,
      marl: m2.solarUtilization,
      mpc: m3.solarUtilization,
      unit: '%',
      lowerIsBetter: false,
    },
    {
      label: 'CO₂ Reduction',
      baseline: m1.totalCO2,
      marl: m2.totalCO2,
      mpc: m3.totalCO2,
      unit: 'kg',
      lowerIsBetter: true,
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white/90">Baseline vs MARL vs MPC — 24-Hour Comparison</h2>
          <p className="text-sm text-white/45">All three policies start from the same weather and battery levels</p>
          <div className="mt-2"><DataSourceBadge variant="full" /></div>
        </div>
        <button
          onClick={runComparison}
          disabled={running}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.04] border border-white/[0.1] text-white/80 text-sm hover:bg-white/[0.08] transition-all disabled:opacity-50"
        >
          Re-run Comparison
        </button>
      </div>

      {/* KPI Cards — show MPC improvement over baseline */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpiCards.map((kpi) => {
          const mpcDiff = kpi.lowerIsBetter
            ? ((kpi.baseline - kpi.mpc) / Math.max(0.01, kpi.baseline)) * 100
            : ((kpi.mpc - kpi.baseline) / Math.max(0.01, kpi.baseline)) * 100;
          const marlDiff = kpi.lowerIsBetter
            ? ((kpi.baseline - kpi.marl) / Math.max(0.01, kpi.baseline)) * 100
            : ((kpi.marl - kpi.baseline) / Math.max(0.01, kpi.baseline)) * 100;
          const mpcImproved = kpi.lowerIsBetter ? kpi.mpc < kpi.baseline : kpi.mpc > kpi.baseline;

          return (
            <div key={kpi.label} className="glass-card p-4">
              <div className="text-xs text-white/45 mb-2">{kpi.label}</div>
              <div className="flex items-baseline gap-2 mb-3">
                <span className={`text-2xl font-bold ${mpcImproved ? 'text-violet-400' : 'text-red-400'}`}>
                  {Math.abs(mpcDiff).toFixed(1)}%
                </span>
                {mpcImproved ? (
                  <TrendingDown className="w-4 h-4 text-violet-300" />
                ) : (
                  <TrendingUp className="w-4 h-4 text-red-400" />
                )}
              </div>
              <div className="text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-white/45">Baseline</span>
                  <span className="text-orange-300 font-mono">{kpi.baseline.toFixed(1)} {kpi.unit}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/45">MARL</span>
                  <span className="text-violet-200 font-mono">{kpi.marl.toFixed(1)} {kpi.unit}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-violet-300/70">MPC</span>
                  <span className="text-violet-300 font-mono font-medium">{kpi.mpc.toFixed(1)} {kpi.unit}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bar Chart Comparison */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">Metric Comparison</h3>
        <BarChartDefs
          prefix="comparison"
          series={[
            { key: 'baseline', color: '#fb923c' },
            { key: 'marl', color: '#c4b5fd' },
            { key: 'mpc', color: '#a78bfa' },
          ]}
        />
        <ResponsiveContainer width="100%" height={340}>
          <BarChart data={comparisonData}>
            <BarChartGrid />
            <XAxis dataKey="metric" axisLine={false} tickLine={false} tick={{ ...barAxisTick, fontSize: 9 }} angle={-20} textAnchor="end" height={70} />
            <YAxis axisLine={false} tickLine={false} tick={barAxisTick} />
            <Tooltip cursor={false} content={BarChartTooltip} />
            <Legend content={<BarChartLegend />} />
            <Bar dataKey="baseline" fill={barFill('comparison', 'baseline')} name="Baseline" radius={[6, 6, 0, 0]} activeBar={barActiveProps('comparison')} />
            <Bar dataKey="marl" fill={barFill('comparison', 'marl')} name="MARL" radius={[6, 6, 0, 0]} activeBar={barActiveProps('comparison')} />
            <Bar dataKey="mpc" fill={barFill('comparison', 'mpc')} name="MPC" radius={[6, 6, 0, 0]} activeBar={barActiveProps('comparison')} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Hourly Grid Buying */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-1">Grid Buying Through the Day</h3>
        <p className="text-xs text-white/45 mb-4">Total kW bought from the grid at each 15-minute step, per policy</p>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={hourlyData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
            <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} interval={15} />
            <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} unit=" kW" />
            <Tooltip
              contentStyle={{
                background: '#080c16',
                border: '1px solid rgba(167,139,250,0.25)',
                borderRadius: '8px',
                fontSize: '12px',
              }}
              labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Line type="monotone" dataKey="baseline" stroke="#fb923c" name="Baseline" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="marl" stroke="#c4b5fd" name="MARL" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="mpc" stroke="#a78bfa" name="MPC" dot={false} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Detailed Table */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">Detailed Metrics</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/[0.1]">
                <th className="text-left py-2 px-3 text-xs text-white/45 font-medium">Metric</th>
                <th className="text-right py-2 px-3 text-xs text-orange-400 font-medium">Baseline</th>
                <th className="text-right py-2 px-3 text-xs text-violet-300 font-medium">MARL</th>
                <th className="text-right py-2 px-3 text-xs text-violet-300 font-medium">MPC</th>
                <th className="text-right py-2 px-3 text-xs text-white/45 font-medium">MPC vs Base</th>
                <th className="text-right py-2 px-3 text-xs text-white/45 font-medium">MPC vs MARL</th>
              </tr>
            </thead>
            <tbody>
              {comparisonData.map((row) => {
                const mpcVsBase = row.mpc - row.baseline;
                const mpcVsMarl = row.mpc - row.marl;
                const pctBase = row.baseline !== 0 ? (mpcVsBase / row.baseline) * 100 : 0;
                const pctMarl = row.marl !== 0 ? (mpcVsMarl / row.marl) * 100 : 0;
                const betterBase = row.lower ? mpcVsBase < 0 : mpcVsBase > 0;
                const betterMarl = row.lower ? mpcVsMarl < 0 : mpcVsMarl > 0;
                return (
                  <tr key={row.metric} className="border-b border-white/[0.04] hover:bg-white/[0.03]">
                    <td className="py-2 px-3 text-white/80">{row.metric}</td>
                    <td className="py-2 px-3 text-right text-orange-300 font-mono">{row.baseline.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-violet-200 font-mono">{row.marl.toFixed(2)}</td>
                    <td className="py-2 px-3 text-right text-violet-300 font-mono font-medium">{row.mpc.toFixed(2)}</td>
                    <td className={`py-2 px-3 text-right font-mono ${betterBase ? 'text-violet-400' : 'text-red-400'}`}>
                      {pctBase >= 0 ? '+' : ''}{pctBase.toFixed(1)}%
                    </td>
                    <td className={`py-2 px-3 text-right font-mono ${betterMarl ? 'text-violet-400' : 'text-red-400'}`}>
                      {pctMarl >= 0 ? '+' : ''}{pctMarl.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Summary */}
      <div className="glass-card p-5 bg-gradient-to-br from-violet-500/5 to-violet-500/5 border-violet-500/20">
        <div className="flex items-start gap-3">
          <Zap className="w-5 h-5 text-violet-300 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-medium text-white/90 mb-1">MPC Optimization Summary</h3>
            <p className="text-sm text-white/55">
              Model Predictive Control achieved{' '}
              <span className="text-violet-400 font-medium">
                {((m1.totalGridImport - m3.totalGridImport) / Math.max(0.01, m1.totalGridImport) * 100).toFixed(1)}% lower grid consumption
              </span>
              {' '}and{' '}
              <span className="text-violet-400 font-medium">
                {((m1.totalCost - m3.totalCost) / Math.max(0.01, m1.totalCost) * 100).toFixed(1)}% lower energy cost
              </span>
              {' '}compared to baseline. Against the trained MARL model, MPC achieved{' '}
              <span className="text-violet-300 font-medium">
                {((m2.totalCost - m3.totalCost) / Math.max(0.01, m2.totalCost) * 100).toFixed(1)}% additional cost savings
              </span>
              {' '}by pre-charging batteries during off-peak hours and planning energy sharing across the full 12-hour horizon.
            </p>
            <p className="text-xs text-white/45 mt-2">
              MPC re-optimizes at every 15-minute timestep with updated forecasts. Its decisions are cost-optimal for the forecasts it has, which carry a small error.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
