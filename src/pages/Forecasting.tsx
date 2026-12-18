import { useMemo, useState } from 'react';
import { TrendingUp, Sun, Zap, DollarSign, AlertTriangle, Cloud } from 'lucide-react';
import type { SimulationEngine } from '@/simulation/engine';
import {
  generateClusterForecast,
  generateForecast,
} from '@/simulation/forecasting';
import { generatePredictiveAlerts } from '@/simulation/anomaly';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  Legend, LineChart, Line, BarChart, Bar,
} from 'recharts';
import { BarChartDefs, BarChartGrid, BarChartLegend, BarChartTooltip, barActiveProps, barAxisTick, barFill } from '@/components/BarChartKit';

export function Forecasting({ engine }: { engine: SimulationEngine }) {
  const [hoursAhead, setHoursAhead] = useState(8);
  const [cloudCover, setCloudCover] = useState(0.2);

  const clusterForecast = useMemo(() => {
    return generateClusterForecast(
      engine.config.buildings,
      engine.currentHour || 8,
      hoursAhead,
      engine.config,
      cloudCover,
      1,
      engine.dayCount
    );
  }, [engine, hoursAhead, cloudCover, engine.currentHour, engine.dayCount]);

  const buildingForecasts = useMemo(() => {
    return generateForecast(
      engine.config.buildings,
      engine.currentHour || 8,
      hoursAhead,
      engine.config,
      cloudCover,
      1,
      engine.dayCount
    );
  }, [engine, hoursAhead, cloudCover, engine.currentHour, engine.dayCount]);

  const predictiveAlerts = useMemo(() => {
    return generatePredictiveAlerts(clusterForecast, engine.currentHour || 8);
  }, [clusterForecast, engine.currentHour]);

  const chartData = clusterForecast.map((f) => ({
    time: f.timestamp,
    solar: f.solar,
    demand: f.demand,
    price: parseFloat(f.price.toFixed(3)),
  }));

  const buildingData = engine.config.buildings.map((b, i) => {
    const forecast = buildingForecasts[i];
    const totalSolar = forecast.points.reduce((s, p) => s + p.solar, 0);
    const totalDemand = forecast.points.reduce((s, p) => s + p.demand, 0);
    return {
      name: b.name,
      solar: parseFloat(totalSolar.toFixed(1)),
      demand: parseFloat(totalDemand.toFixed(1)),
    };
  });

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Controls */}
      <div className="glass-card p-4 flex flex-wrap items-center gap-6">
        <div className="flex items-center gap-3">
          <TrendingUp className="w-5 h-5 text-violet-200" />
          <span className="text-sm font-medium text-white/90">Energy Forecasting</span>
          <span className="text-[10px] text-white/45 bg-white/[0.04] px-2 py-0.5 rounded-full border border-white/[0.08]">
            Simulated Forecast
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-white/45">Forecast Horizon:</span>
          {[4, 8, 12, 24].map((h) => (
            <button
              key={h}
              onClick={() => setHoursAhead(h)}
              className={`px-2.5 py-1 text-xs rounded-md transition-all ${
                hoursAhead === h
                  ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30'
                  : 'text-white/45 hover:text-white/80 border border-transparent'
              }`}
            >
              {h}h
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Cloud className="w-4 h-4 text-white/55" />
          <span className="text-xs text-white/45">Cloud Cover:</span>
          <input
            type="range"
            min="0" max="1" step="0.05"
            value={cloudCover}
            onChange={(e) => setCloudCover(parseFloat(e.target.value))}
            className="w-24 h-1.5 bg-white/[0.05] rounded-full appearance-none cursor-pointer accent-violet-400"
          />
          <span className="text-xs text-violet-200 font-mono w-10">{(cloudCover * 100).toFixed(0)}%</span>
        </div>
      </div>

      {/* Predictive Alerts */}
      {predictiveAlerts.length > 0 && (
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-medium text-white/90">Predictive Alerts</h3>
          </div>
          <div className="space-y-2">
            {predictiveAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-xs border ${
                  alert.severity === 'critical'
                    ? 'bg-red-500/10 border-red-500/30 text-red-300'
                    : alert.severity === 'warning'
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                    : 'bg-violet-500/10 border-violet-500/30 text-violet-200'
                }`}
              >
                <span className="font-mono text-white/55">+{alert.hoursAhead}h</span>
                <span>{alert.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cluster Forecast Chart */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">
          Cluster Solar & Demand Forecast — Next {hoursAhead} Hours
        </h3>
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="fcSolar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.4} />
                <stop offset="100%" stopColor="#fbbf24" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="fcDemand" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#c4b5fd" stopOpacity={0.4} />
                <stop offset="100%" stopColor="#c4b5fd" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
            <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
            <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
            <Tooltip
              contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }}
              labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Area type="monotone" dataKey="solar" stroke="#fbbf24" strokeWidth={2} fill="url(#fcSolar)" name="Solar (kW)" />
            <Area type="monotone" dataKey="demand" stroke="#c4b5fd" strokeWidth={2} fill="url(#fcDemand)" name="Demand (kW)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Price forecast + Building breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">Grid Price Forecast</h3>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
              <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
              <Tooltip
                contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }}
                labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
              />
              <Line type="stepAfter" dataKey="price" stroke="#f87171" strokeWidth={2} dot={false} name="Price ($/kWh)" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">Building-Level Forecast Totals</h3>
          <BarChartDefs
            prefix="forecast-building"
            series={[
              { key: 'solar', color: '#fbbf24' },
              { key: 'demand', color: '#c4b5fd' },
            ]}
          />
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={buildingData}>
              <BarChartGrid />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={barAxisTick} />
              <YAxis axisLine={false} tickLine={false} tick={barAxisTick} />
              <Tooltip cursor={false} content={BarChartTooltip} />
              <Legend content={<BarChartLegend />} />
              <Bar dataKey="solar" fill={barFill('forecast-building', 'solar')} name="Solar (kW)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('forecast-building')} />
              <Bar dataKey="demand" fill={barFill('forecast-building', 'demand')} name="Demand (kW)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('forecast-building')} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Forecast Table */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">Hourly Forecast Detail</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/[0.1]">
                <th className="text-left py-2 px-3 text-xs text-white/45">Time</th>
                <th className="text-right py-2 px-3 text-xs text-amber-400">Solar (kW)</th>
                <th className="text-right py-2 px-3 text-xs text-violet-200">Demand (kW)</th>
                <th className="text-right py-2 px-3 text-xs text-white/45">Net (kW)</th>
                <th className="text-right py-2 px-3 text-xs text-red-400">Price ($/kWh)</th>
                <th className="text-right py-2 px-3 text-xs text-white/45">Tier</th>
              </tr>
            </thead>
            <tbody>
              {clusterForecast.map((f, i) => {
                const net = f.solar - f.demand;
                return (
                  <tr key={i} className="border-b border-white/[0.04] hover:bg-white/[0.03]">
                    <td className="py-2 px-3 text-white/80 font-mono text-xs">+{i + 1}h · {f.timestamp}</td>
                    <td className="py-2 px-3 text-right text-amber-300 font-mono">{f.solar.toFixed(1)}</td>
                    <td className="py-2 px-3 text-right text-violet-200 font-mono">{f.demand.toFixed(1)}</td>
                    <td className={`py-2 px-3 text-right font-mono ${net >= 0 ? 'text-violet-400' : 'text-red-400'}`}>
                      {net >= 0 ? '+' : ''}{net.toFixed(1)}
                    </td>
                    <td className="py-2 px-3 text-right text-red-300 font-mono">{f.price.toFixed(3)}</td>
                    <td className="py-2 px-3 text-right text-white/55 text-xs">{f.priceTier}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
