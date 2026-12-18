import { useMemo } from 'react';
import { Leaf, TrendingDown, TrendingUp, Sun, Grid3x3, TreePine } from 'lucide-react';
import { AnimatedNumber } from '@/components/AnimatedNumber';
import type { SimulationEngine } from '@/simulation/engine';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  BarChart, Bar, Legend,
} from 'recharts';
import { BarChartDefs, BarChartGrid, BarChartLegend, BarChartTooltip, barActiveProps, barAxisTick, barFill } from '@/components/BarChartKit';

export function CarbonIntelligence({ engine }: { engine: SimulationEngine }) {
  const history = engine.history;
  const config = engine.config;

  const carbonData = useMemo(() => {
    if (history.length === 0) return null;

    const dtHours = config.timeStepMinutes / 60;
    let totalGridImport = 0;
    let totalSolarUtilized = 0;
    let totalDemand = 0;

    const timeline = history.map((s) => {
      const gridCO2 = s.totalGridImport * config.gridEmissionFactor * dtHours;
      const solarAvoided = s.totalSolar * (s.solarUtilization / 100) * config.gridEmissionFactor * dtHours;
      totalGridImport += s.totalGridImport * dtHours;
      totalSolarUtilized += s.totalSolar * (s.solarUtilization / 100) * dtHours;
      totalDemand += s.totalDemand * dtHours;
      return {
        time: s.timestamp,
        emissions: parseFloat(gridCO2.toFixed(3)),
        avoided: parseFloat(solarAvoided.toFixed(3)),
        renewableShare: parseFloat(s.renewableShare.toFixed(1)),
      };
    });

    const totalEmissions = totalGridImport * config.gridEmissionFactor;
    const totalAvoided = totalSolarUtilized * config.gridEmissionFactor;
    const netCarbon = totalAvoided - totalEmissions;
    const renewableShare = totalDemand > 0 ? (totalSolarUtilized / totalDemand) * 100 : 0;

    // Building-level emissions
    const buildingEmissions = config.buildings.map((bConfig) => {
      let gridKwh = 0;
      let solarKwh = 0;
      for (const s of history) {
        const b = s.buildings.find((bl) => bl.id === bConfig.id);
        if (b) {
          gridKwh += b.gridImport * dtHours;
          solarKwh += b.solarUtilized * dtHours;
        }
      }
      return {
        name: bConfig.name,
        emissions: parseFloat((gridKwh * config.gridEmissionFactor).toFixed(2)),
        avoided: parseFloat((solarKwh * config.gridEmissionFactor).toFixed(2)),
      };
    });

    return {
      timeline,
      totalEmissions: parseFloat(totalEmissions.toFixed(2)),
      totalAvoided: parseFloat(totalAvoided.toFixed(2)),
      netCarbon: parseFloat(netCarbon.toFixed(2)),
      renewableShare: parseFloat(renewableShare.toFixed(1)),
      totalGridImport: parseFloat(totalGridImport.toFixed(2)),
      buildingEmissions,
    };
  }, [history, config]);

  if (!carbonData) {
    return (
      <div className="flex items-center justify-center h-[60vh] text-white/45">
        <div className="text-center">
          <Leaf className="w-12 h-12 mx-auto mb-4 text-white/30" />
          <p className="text-lg">No carbon data available</p>
          <p className="text-sm mt-1">Run the simulation to calculate carbon impact</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* SDG 7 Banner */}
      <div className="glass-card p-5 bg-gradient-to-br from-violet-500/5 to-amber-500/5 border-violet-500/20">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center">
            <TreePine className="w-5 h-5 text-violet-300" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-violet-200">SDG 7: Carbon Intelligence</h2>
            <p className="text-xs text-white/45">Estimated emissions based on configurable grid emission factor ({config.gridEmissionFactor} kg CO₂/kWh)</p>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-card p-4">
          <div className="flex items-center justify-between mb-2">
            <Grid3x3 className="w-5 h-5 text-red-400" />
            <span className="text-[10px] text-white/45 uppercase">Cumulative</span>
          </div>
          <div className="text-2xl font-bold text-red-400">
            <AnimatedNumber value={carbonData.totalEmissions} decimals={2} suffix=" kg" />
          </div>
          <div className="text-xs text-white/45 mt-1">CO₂ Emissions from Grid</div>
        </div>

        <div className="glass-card p-4">
          <div className="flex items-center justify-between mb-2">
            <Sun className="w-5 h-5 text-amber-400" />
            <span className="text-[10px] text-white/45 uppercase">Cumulative</span>
          </div>
          <div className="text-2xl font-bold text-violet-400">
            <AnimatedNumber value={carbonData.totalAvoided} decimals={2} suffix=" kg" />
          </div>
          <div className="text-xs text-white/45 mt-1">CO₂ Avoided via Solar</div>
        </div>

        <div className="glass-card p-4">
          <div className="flex items-center justify-between mb-2">
            <Leaf className="w-5 h-5 text-violet-300" />
            <span className="text-[10px] text-white/45 uppercase">Net Impact</span>
          </div>
          <div className={`text-2xl font-bold ${carbonData.netCarbon >= 0 ? 'text-violet-400' : 'text-red-400'}`}>
            <AnimatedNumber value={Math.abs(carbonData.netCarbon)} decimals={2} prefix={carbonData.netCarbon >= 0 ? '+' : '-'} suffix=" kg" />
          </div>
          <div className="text-xs text-white/45 mt-1">Net Carbon Balance</div>
        </div>

        <div className="glass-card p-4">
          <div className="flex items-center justify-between mb-2">
            <TrendingUp className="w-5 h-5 text-violet-300" />
            <span className="text-[10px] text-white/45 uppercase">Share</span>
          </div>
          <div className="text-2xl font-bold text-violet-200">
            <AnimatedNumber value={carbonData.renewableShare} decimals={1} suffix="%" />
          </div>
          <div className="text-xs text-white/45 mt-1">Renewable Energy Share</div>
        </div>
      </div>

      {/* Emissions timeline */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">CO₂ Emissions vs Avoided Over Time</h3>
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={carbonData.timeline}>
            <defs>
              <linearGradient id="emissionsGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f87171" stopOpacity={0.4} />
                <stop offset="100%" stopColor="#f87171" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="avoidedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a78bfa" stopOpacity={0.4} />
                <stop offset="100%" stopColor="#a78bfa" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
            <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
            <Tooltip
              contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.2)', borderRadius: '8px', fontSize: '12px' }}
              labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            <Area type="monotone" dataKey="emissions" stroke="#f87171" strokeWidth={2} fill="url(#emissionsGrad)" name="CO₂ Emissions (kg)" />
            <Area type="monotone" dataKey="avoided" stroke="#a78bfa" strokeWidth={2} fill="url(#avoidedGrad)" name="CO₂ Avoided (kg)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Building-level carbon */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">Building-Level Carbon Impact</h3>
        <BarChartDefs
          prefix="carbon"
          series={[
            { key: 'emissions', color: '#f87171' },
            { key: 'avoided', color: '#a78bfa' },
          ]}
        />
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={carbonData.buildingEmissions}>
            <BarChartGrid />
            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={barAxisTick} />
            <YAxis axisLine={false} tickLine={false} tick={barAxisTick} />
            <Tooltip cursor={false} content={BarChartTooltip} />
            <Legend content={<BarChartLegend />} />
            <Bar dataKey="emissions" fill={barFill('carbon', 'emissions')} name="CO₂ Emissions (kg)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('carbon')} />
            <Bar dataKey="avoided" fill={barFill('carbon', 'avoided')} name="CO₂ Avoided (kg)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('carbon')} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Equivalents */}
      <div className="glass-card p-5 bg-gradient-to-br from-violet-500/5 to-violet-500/5 border-violet-500/20">
        <h3 className="text-sm font-medium text-violet-200 mb-4">Environmental Equivalents (Estimated)</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="text-center">
            <TreePine className="w-8 h-8 text-violet-300 mx-auto mb-2" />
            <div className="text-2xl font-bold text-violet-200">
              {(carbonData.totalAvoided / 21).toFixed(1)}
            </div>
            <div className="text-xs text-white/45">Trees needed to absorb equivalent CO₂ (per year)</div>
          </div>
          <div className="text-center">
            <TrendingDown className="w-8 h-8 text-violet-300 mx-auto mb-2" />
            <div className="text-2xl font-bold text-violet-200">
              {(carbonData.totalAvoided / 0.12).toFixed(0)}
            </div>
            <div className="text-xs text-white/45">km of EV driving avoided</div>
          </div>
          <div className="text-center">
            <Sun className="w-8 h-8 text-amber-400 mx-auto mb-2" />
            <div className="text-2xl font-bold text-amber-300">
              {(carbonData.renewableShare).toFixed(1)}%
            </div>
            <div className="text-xs text-white/45">of demand met by renewable energy</div>
          </div>
        </div>
        <p className="text-xs text-white/45 mt-4 text-center">
          Estimates based on approximation: 1 tree absorbs ~21 kg CO₂/year, EV emits ~0.12 kg CO₂/km.
          These are illustrative equivalents, not precise measurements.
        </p>
      </div>
    </div>
  );
}
