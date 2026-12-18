import { useMemo, useState } from 'react';
import type { SimulationEngine } from '@/simulation/engine';
import {
  AreaChart, Area, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { BarChartDefs, BarChartGrid, BarChartLegend, BarChartTooltip, barActiveProps, barAxisTick, barFill } from '@/components/BarChartKit';

type MetricKey = 'solar_demand' | 'grid' | 'battery_soc' | 'sharing' | 'cost' | 'reward';

const METRICS: { key: MetricKey; label: string }[] = [
  { key: 'solar_demand', label: 'Solar vs Demand' },
  { key: 'grid', label: 'Grid Consumption' },
  { key: 'battery_soc', label: 'Battery SOC' },
  { key: 'sharing', label: 'Energy Sharing' },
  { key: 'cost', label: 'Electricity Cost' },
  { key: 'reward', label: 'MARL Reward' },
];

export function Analytics({ engine }: { engine: SimulationEngine }) {
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('solar_demand');
  const [selectedBuilding, setSelectedBuilding] = useState<string>('all');

  const history = engine.history;

  const chartData = useMemo(() => {
    if (history.length === 0) return [];

    if (selectedBuilding === 'all') {
      return history.map((s) => ({
        time: s.timestamp,
        solar: parseFloat(s.totalSolar.toFixed(2)),
        demand: parseFloat(s.totalDemand.toFixed(2)),
        grid: parseFloat(s.totalGridImport.toFixed(2)),
        battery: parseFloat(s.avgBatterySoc.toFixed(1)),
        sharing: parseFloat(s.totalEnergyShared.toFixed(2)),
        cost: parseFloat(s.cumulativeCost.toFixed(2)),
        reward: parseFloat(s.clusterReward.toFixed(3)),
      }));
    } else {
      return history.map((s) => {
        const b = s.buildings.find((bl) => bl.id === selectedBuilding);
        if (!b) return { time: s.timestamp, solar: 0, demand: 0, grid: 0, battery: 0, sharing: 0, cost: 0, reward: 0 };
        const socPct = (b.battery.soc / b.battery.capacity) * 100;
        return {
          time: s.timestamp,
          solar: parseFloat(b.solarOutput.toFixed(2)),
          demand: parseFloat(b.demand.toFixed(2)),
          grid: parseFloat(b.gridImport.toFixed(2)),
          battery: parseFloat(socPct.toFixed(1)),
          sharing: parseFloat((b.energySharedOut + b.energySharedIn).toFixed(2)),
          cost: parseFloat((b.gridImport * s.gridPrice).toFixed(2)),
          reward: parseFloat(b.reward.toFixed(3)),
        };
      });
    }
  }, [history, selectedBuilding]);

  // Building-level consumption bar data
  const buildingData = useMemo(() => {
    if (history.length === 0) return [];
    const dtHours = engine.config.timeStepMinutes / 60;
    return engine.config.buildings.map((bConfig) => {
      let solar = 0, demand = 0, grid = 0, shared = 0;
      for (const s of history) {
        const b = s.buildings.find((bl) => bl.id === bConfig.id);
        if (b) {
          solar += b.solarOutput * dtHours;
          demand += b.demand * dtHours;
          grid += b.gridImport * dtHours;
          shared += (b.energySharedOut + b.energySharedIn) * dtHours;
        }
      }
      return {
        name: bConfig.name,
        solar: parseFloat(solar.toFixed(1)),
        demand: parseFloat(demand.toFixed(1)),
        grid: parseFloat(grid.toFixed(1)),
        shared: parseFloat(shared.toFixed(1)),
      };
    });
  }, [history, engine]);

  if (history.length === 0) {
    return (
      <div className="flex items-center justify-center h-[60vh] text-white/45">
        <div className="text-center">
          <BarChart3 className="w-12 h-12 mx-auto mb-4 text-white/30" />
          <p className="text-lg">No analytics data</p>
          <p className="text-sm mt-1">Run the simulation to generate analytics data</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xs text-white/45">Metric:</span>
          <select
            value={selectedMetric}
            onChange={(e) => setSelectedMetric(e.target.value as MetricKey)}
            className="bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-1.5 text-sm text-white/90 focus:outline-none focus:border-violet-400/50"
          >
            {METRICS.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-white/45">Building:</span>
          <select
            value={selectedBuilding}
            onChange={(e) => setSelectedBuilding(e.target.value)}
            className="bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-1.5 text-sm text-white/90 focus:outline-none focus:border-violet-400/50"
          >
            <option value="all">All Buildings</option>
            {engine.config.buildings.map((b) => (
              <option key={b.id} value={b.id}>{b.id} — {b.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Chart */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">
          {METRICS.find((m) => m.key === selectedMetric)?.label}
          {selectedBuilding !== 'all' && ` — ${selectedBuilding}`}
        </h3>
        <ResponsiveContainer width="100%" height={300}>
          {renderChart(selectedMetric, chartData)}
        </ResponsiveContainer>
      </div>

      {/* Building-level consumption */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">Building-Level Energy Consumption (Cumulative)</h3>
        <BarChartDefs
          prefix="analytics-building"
          series={[
            { key: 'solar', color: '#fbbf24' },
            { key: 'demand', color: '#c4b5fd' },
            { key: 'grid', color: '#f87171' },
            { key: 'shared', color: '#f0abfc' },
          ]}
        />
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={buildingData}>
            <BarChartGrid />
            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={barAxisTick} />
            <YAxis axisLine={false} tickLine={false} tick={barAxisTick} />
            <Tooltip cursor={false} content={BarChartTooltip} />
            <Legend content={<BarChartLegend />} />
            <Bar dataKey="solar" fill={barFill('analytics-building', 'solar')} name="Solar (kWh)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('analytics-building')} />
            <Bar dataKey="demand" fill={barFill('analytics-building', 'demand')} name="Demand (kWh)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('analytics-building')} />
            <Bar dataKey="grid" fill={barFill('analytics-building', 'grid')} name="Grid (kWh)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('analytics-building')} />
            <Bar dataKey="shared" fill={barFill('analytics-building', 'shared')} name="Shared (kWh)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('analytics-building')} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Two-column secondary charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">Renewable Utilization Over Time</h3>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={history.slice(-96).map((s) => ({
              time: s.timestamp,
              renewable: parseFloat(s.renewableShare.toFixed(1)),
              solar: parseFloat(s.solarUtilization.toFixed(1)),
            }))}>
              <defs>
                <linearGradient id="renewGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#a78bfa" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#a78bfa" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} domain={[0, 100]} />
              <Tooltip
                contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }}
                labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
              />
              <Area type="monotone" dataKey="renewable" stroke="#a78bfa" strokeWidth={2} fill="url(#renewGrad)" name="Renewable Share %" />
              <Area type="monotone" dataKey="solar" stroke="#fbbf24" strokeWidth={2} fill="none" name="Solar Utilization %" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">Grid Price Over Time</h3>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={history.slice(-96).map((s) => ({
              time: s.timestamp,
              price: parseFloat(s.gridPrice.toFixed(3)),
              tier: s.priceTier,
            }))}>
              <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
              <Tooltip
                contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }}
                labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
              />
              <Line type="stepAfter" dataKey="price" stroke="#f87171" strokeWidth={2} dot={false} name="Price ($/kWh)" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function renderChart(metric: MetricKey, data: any[]) {
  const tooltipStyle = {
    background: '#080c16',
    border: '1px solid rgba(167,139,250,0.25)',
    borderRadius: '8px',
    fontSize: '12px',
  };
  const labelStyle = { color: 'rgba(255,255,255,0.55)' };
  const axisStyle = { fontSize: 10, fill: 'rgba(255,255,255,0.45)' };

  switch (metric) {
    case 'solar_demand':
      return (
        <AreaChart data={data}>
          <defs>
            <linearGradient id="aSolar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#fbbf24" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="aDemand" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#c4b5fd" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#c4b5fd" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
          <XAxis dataKey="time" tick={axisStyle} interval="preserveStartEnd" />
          <YAxis tick={axisStyle} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={labelStyle} />
          <Area type="monotone" dataKey="solar" stroke="#fbbf24" strokeWidth={2} fill="url(#aSolar)" name="Solar (kW)" />
          <Area type="monotone" dataKey="demand" stroke="#c4b5fd" strokeWidth={2} fill="url(#aDemand)" name="Demand (kW)" />
        </AreaChart>
      );
    case 'grid':
      return (
        <AreaChart data={data}>
          <defs>
            <linearGradient id="aGrid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f87171" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#f87171" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
          <XAxis dataKey="time" tick={axisStyle} interval="preserveStartEnd" />
          <YAxis tick={axisStyle} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={labelStyle} />
          <Area type="monotone" dataKey="grid" stroke="#f87171" strokeWidth={2} fill="url(#aGrid)" name="Grid Import (kW)" />
        </AreaChart>
      );
    case 'battery_soc':
      return (
        <AreaChart data={data}>
          <defs>
            <linearGradient id="aBatt" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#60a5fa" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
          <XAxis dataKey="time" tick={axisStyle} interval="preserveStartEnd" />
          <YAxis tick={axisStyle} domain={[0, 100]} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={labelStyle} />
          <Area type="monotone" dataKey="battery" stroke="#60a5fa" strokeWidth={2} fill="url(#aBatt)" name="Battery SOC (%)" />
        </AreaChart>
      );
    case 'sharing':
      return (
        <AreaChart data={data}>
          <defs>
            <linearGradient id="aShare" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f0abfc" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#f0abfc" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
          <XAxis dataKey="time" tick={axisStyle} interval="preserveStartEnd" />
          <YAxis tick={axisStyle} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={labelStyle} />
          <Area type="monotone" dataKey="sharing" stroke="#f0abfc" strokeWidth={2} fill="url(#aShare)" name="Energy Shared (kW)" />
        </AreaChart>
      );
    case 'cost':
      return (
        <AreaChart data={data}>
          <defs>
            <linearGradient id="aCost" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a78bfa" stopOpacity={0.4} />
              <stop offset="100%" stopColor="#a78bfa" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
          <XAxis dataKey="time" tick={axisStyle} interval="preserveStartEnd" />
          <YAxis tick={axisStyle} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={labelStyle} />
          <Area type="monotone" dataKey="cost" stroke="#a78bfa" strokeWidth={2} fill="url(#aCost)" name="Cumulative Cost ($)" />
        </AreaChart>
      );
    case 'reward':
      return (
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
          <XAxis dataKey="time" tick={axisStyle} interval="preserveStartEnd" />
          <YAxis tick={axisStyle} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={labelStyle} />
          <Line type="monotone" dataKey="reward" stroke="#c4b5fd" strokeWidth={2} dot={false} name="Cluster Reward" />
        </LineChart>
      );
    default:
      return <AreaChart data={data} />;
  }
}
