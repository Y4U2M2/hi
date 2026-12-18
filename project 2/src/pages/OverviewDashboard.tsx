import { Sun, Zap, Battery, Grid3x3, Leaf, DollarSign, TrendingUp, Gauge } from 'lucide-react';
import { AnimatedNumber } from '@/components/AnimatedNumber';
import type { SimulationStep } from '@/types';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';

export function OverviewDashboard({
  currentStep,
  history,
}: {
  currentStep: SimulationStep | null;
  history: SimulationStep[];
}) {
  if (!currentStep) {
    return (
      <div className="flex items-center justify-center h-[60vh] text-white/45">
        <div className="text-center">
          <Gauge className="w-12 h-12 mx-auto mb-4 text-white/30" />
          <p className="text-lg">Simulation not started</p>
          <p className="text-sm mt-1">Press Start to begin the energy simulation</p>
        </div>
      </div>
    );
  }

  const kpis = [
    {
      label: 'Solar Generation',
      value: currentStep.totalSolar,
      unit: 'kW',
      icon: Sun,
      color: 'text-amber-400',
    },
    {
      label: 'Energy Demand',
      value: currentStep.totalDemand,
      unit: 'kW',
      icon: Zap,
      color: 'text-violet-200',
    },
    {
      label: 'Avg Battery SOC',
      value: currentStep.avgBatterySoc,
      unit: '%',
      icon: Battery,
      color: 'text-blue-400',
    },
    {
      label: 'Grid Import',
      value: currentStep.totalGridImport,
      unit: 'kW',
      icon: Grid3x3,
      color: 'text-red-400',
    },
    {
      label: 'Solar Utilization',
      value: currentStep.solarUtilization,
      unit: '%',
      icon: TrendingUp,
      color: 'text-amber-300',
    },
    {
      label: 'Energy Cost',
      value: currentStep.cumulativeCost,
      unit: '$',
      decimals: 2,
      icon: DollarSign,
      color: 'text-violet-300',
    },
    {
      label: 'CO₂ Avoided',
      value: currentStep.cumulativeCO2Avoided,
      unit: 'kg',
      decimals: 2,
      icon: Leaf,
      color: 'text-violet-300',
    },
    {
      label: 'Renewable Share',
      value: currentStep.renewableShare,
      unit: '%',
      icon: Gauge,
      color: 'text-violet-200',
    },
  ];

  // Chart data from recent history
  const chartData = history.slice(-48).map((s) => ({
    time: s.timestamp,
    solar: parseFloat(s.totalSolar.toFixed(1)),
    demand: parseFloat(s.totalDemand.toFixed(1)),
    grid: parseFloat(s.totalGridImport.toFixed(1)),
    battery: parseFloat(s.avgBatterySoc.toFixed(1)),
  }));

  return (
    <div className="space-y-6 animate-fade-in">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="glass-card glass-card-hover p-4"
            >
              <div className="flex items-center justify-between mb-3">
                <Icon className={`w-5 h-5 ${kpi.color}`} />
                <span className="text-[10px] text-violet-100/65 uppercase tracking-wider">
                  {kpi.unit === '$' ? 'Cumulative' : 'Current'}
                </span>
              </div>
              <div className={`text-2xl font-bold ${kpi.color}`}>
                <AnimatedNumber
                  value={kpi.value}
                  decimals={kpi.decimals ?? 1}
                  suffix={kpi.unit === '$' ? '' : ` ${kpi.unit}`}
                  prefix={kpi.unit === '$' ? '$' : ''}
                />
              </div>
              <div className="text-xs text-white/70 mt-1">{kpi.label}</div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Solar vs Demand (Recent)</h3>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="solarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#fbbf24" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="demandGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#c4b5fd" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#c4b5fd" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
              <Tooltip
                contentStyle={{
                  background: '#080c16',
                  border: '1px solid rgba(167,139,250,0.25)',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
              />
              <Area type="monotone" dataKey="solar" stroke="#fbbf24" strokeWidth={2} fill="url(#solarGrad)" name="Solar (kW)" />
              <Area type="monotone" dataKey="demand" stroke="#c4b5fd" strokeWidth={2} fill="url(#demandGrad)" name="Demand (kW)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Grid Import & Battery SOC</h3>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="gridGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f87171" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#f87171" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="battGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#60a5fa" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
              <Tooltip
                contentStyle={{
                  background: '#080c16',
                  border: '1px solid rgba(167,139,250,0.25)',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
              />
              <Area type="monotone" dataKey="grid" stroke="#f87171" strokeWidth={2} fill="url(#gridGrad)" name="Grid Import (kW)" />
              <Area type="monotone" dataKey="battery" stroke="#60a5fa" strokeWidth={2} fill="url(#battGrad)" name="Battery SOC (%)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Building Summary */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Building Cluster Status</h3>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {currentStep.buildings.map((b) => (
            <div
              key={b.id}
              className="bg-white/[0.04] rounded-xl p-3 border border-white/[0.08]"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-white/80">{b.id}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                    b.agentStatus === 'SHARING' || b.agentStatus === 'OPTIMIZING'
                      ? 'bg-violet-500/15 text-violet-200'
                      : b.agentStatus === 'IMPORTING'
                      ? 'bg-red-500/15 text-red-300'
                      : 'bg-white/[0.08] text-white/55'
                  }`}
                >
                  {b.agentStatus}
                </span>
              </div>
              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-white/45">Solar</span>
                  <span className="text-amber-400">{b.solarOutput.toFixed(1)} kW</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/45">Demand</span>
                  <span className="text-violet-200">{b.demand.toFixed(1)} kW</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/45">Battery</span>
                  <span className="text-blue-400">
                    {((b.battery.soc / b.battery.capacity) * 100).toFixed(0)}%
                  </span>
                </div>
                {b.energySharedOut > 0.1 && (
                  <div className="flex justify-between">
                    <span className="text-white/45">Sharing</span>
                    <span className="text-pink-300">→ {b.energySharedOut.toFixed(1)} kW</span>
                  </div>
                )}
                {b.energySharedIn > 0.1 && (
                  <div className="flex justify-between">
                    <span className="text-white/45">Receiving</span>
                    <span className="text-pink-300">← {b.energySharedIn.toFixed(1)} kW</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
