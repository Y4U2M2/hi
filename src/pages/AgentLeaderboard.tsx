import { useMemo } from 'react';
import { Trophy, Bot, Sun, Grid3x3, Battery, Share2, Award } from 'lucide-react';
import type { SimulationEngine } from '@/simulation/engine';
import { computeAgentScores } from '@/simulation/leaderboard';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import { BarChartDefs, BarChartGrid, BarChartLegend, BarChartTooltip, barActiveProps, barAxisTick, barFill } from '@/components/BarChartKit';

export function AgentLeaderboard({ engine }: { engine: SimulationEngine }) {
  const scores = useMemo(() => {
    return computeAgentScores(engine.history, engine.config);
  }, [engine.history, engine.config]);

  if (scores.length === 0) {
    return (
      <div className="flex items-center justify-center h-[60vh] text-white/45">
        <div className="text-center">
          <Trophy className="w-12 h-12 mx-auto mb-4 text-white/30" />
          <p className="text-lg">No scores yet</p>
          <p className="text-sm mt-1">Run the simulation to see agent performance rankings</p>
        </div>
      </div>
    );
  }

  const maxScore = Math.max(...scores.map((s) => s.overallScore));

  const barData = scores.map((s) => ({
    name: s.agentLabel,
    building: s.buildingName,
    score: s.overallScore,
    reward: s.totalReward,
    solar: parseFloat(s.solarUtilization.toFixed(1)),
    grid: parseFloat(s.gridDependence.toFixed(1)),
    sharing: parseFloat(s.energyShared.toFixed(1)),
  }));

  const radarData = scores.map((s) => ({
    agent: s.agentLabel,
    solarUtil: parseFloat(s.solarUtilization.toFixed(1)),
    gridIndep: parseFloat((100 - s.gridDependence).toFixed(1)),
    sharing: parseFloat(Math.min(100, s.energyShared * 3).toFixed(1)),
    batteryEff: parseFloat(s.batteryEfficiency.toFixed(1)),
  }));

  const medalColors = ['text-amber-400', 'text-white/80', 'text-orange-400'];
  const medalBg = ['from-amber-500/15 to-amber-500/5 border-amber-500/30', 'from-white/[0.04] to-white/[0.02] border-white/[0.08]', 'from-orange-500/10 to-orange-500/5 border-orange-500/20'];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="glass-card p-4 flex items-center gap-3">
        <Trophy className="w-5 h-5 text-amber-400" />
        <div>
          <span className="text-sm font-medium text-white/90">Agent Performance Leaderboard</span>
          <span className="text-[10px] text-white/45 bg-white/[0.04] px-2 py-0.5 rounded-full border border-white/[0.08] ml-2">
            Calculated from Simulation Data
          </span>
        </div>
      </div>

      {/* Top 3 Podium */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {scores.slice(0, 3).map((s, i) => (
          <div
            key={s.buildingId}
            className={`glass-card p-5 bg-gradient-to-br ${medalBg[i] || 'from-white/[0.04] to-white/[0.02] border-white/[0.06]'}`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                {i < 3 && (
                  <div className={`text-2xl font-bold ${medalColors[i]}`}>
                    {i === 0 ? '1st' : i === 1 ? '2nd' : '3rd'}
                  </div>
                )}
                <div>
                  <div className="text-sm font-semibold text-white/90">{s.agentLabel}</div>
                  <div className="text-xs text-white/45">{s.buildingName}</div>
                </div>
              </div>
              <Award className={`w-6 h-6 ${medalColors[i]}`} />
            </div>
            <div className="text-3xl font-bold text-white mb-3">{s.overallScore}</div>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-white/45">Solar Utilization</span>
                <span className="text-amber-400">{s.solarUtilization.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/45">Grid Dependence</span>
                <span className="text-red-400">{s.gridDependence.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/45">Energy Shared</span>
                <span className="text-pink-300">{s.energyShared.toFixed(2)} kWh</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/45">Total Reward</span>
                <span className={`font-mono ${s.totalReward >= 0 ? 'text-violet-400' : 'text-red-400'}`}>
                  {s.totalReward >= 0 ? '+' : ''}{s.totalReward.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Full leaderboard */}
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-4">Full Rankings</h3>
        <div className="space-y-2">
          {scores.map((s, i) => (
            <div
              key={s.buildingId}
              className="flex items-center gap-4 bg-white/[0.03] rounded-lg px-4 py-3 hover:bg-white/[0.04] transition-colors"
            >
              <div className="text-lg font-bold text-white/55 w-8">#{i + 1}</div>
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-400/15 to-fuchsia-400/15 border border-violet-400/20 flex items-center justify-center">
                <Bot className="w-5 h-5 text-violet-300" />
              </div>
              <div className="flex-1">
                <div className="text-sm font-medium text-white/90">{s.agentLabel} · {s.buildingName}</div>
                <div className="text-xs text-white/45">{s.buildingId}</div>
              </div>
              {/* Score bar */}
              <div className="flex-1 max-w-[200px]">
                <div className="h-2 bg-white/[0.05] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-violet-400 to-fuchsia-400 rounded-full transition-all duration-700"
                    style={{ width: `${(s.overallScore / maxScore) * 100}%` }}
                  />
                </div>
              </div>
              <div className="text-xl font-bold text-violet-200 w-12 text-right">{s.overallScore}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">Metric Comparison by Agent</h3>
          <BarChartDefs
            prefix="leaderboard"
            series={[
              { key: 'solar', color: '#fbbf24' },
              { key: 'grid', color: '#f87171' },
              { key: 'sharing', color: '#f0abfc' },
            ]}
          />
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={barData}>
              <BarChartGrid />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={barAxisTick} />
              <YAxis axisLine={false} tickLine={false} tick={barAxisTick} />
              <Tooltip cursor={false} content={BarChartTooltip} />
              <Legend content={<BarChartLegend />} />
              <Bar dataKey="solar" fill={barFill('leaderboard', 'solar')} name="Solar Util (%)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('leaderboard')} />
              <Bar dataKey="grid" fill={barFill('leaderboard', 'grid')} name="Grid Dependence (%)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('leaderboard')} />
              <Bar dataKey="sharing" fill={barFill('leaderboard', 'sharing')} name="Shared (kWh)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('leaderboard')} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">Agent Performance Radar</h3>
          <ResponsiveContainer width="100%" height={260}>
            <RadarChart data={radarData}>
              <PolarGrid stroke="#111827" />
              <PolarAngleAxis dataKey="agent" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.55)' }} />
              <PolarRadiusAxis tick={{ fontSize: 8, fill: 'rgba(255,255,255,0.45)' }} angle={90} domain={[0, 100]} />
              <Radar name="Solar Util" dataKey="solarUtil" stroke="#fbbf24" fill="#fbbf24" fillOpacity={0.1} strokeWidth={1.5} />
              <Radar name="Grid Independence" dataKey="gridIndep" stroke="#c4b5fd" fill="#c4b5fd" fillOpacity={0.1} strokeWidth={1.5} />
              <Radar name="Sharing" dataKey="sharing" stroke="#f0abfc" fill="#f0abfc" fillOpacity={0.1} strokeWidth={1.5} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Note */}
      <div className="glass-card p-4 bg-white/[0.03]">
        <p className="text-xs text-white/45">
          Scores are calculated from simulation data using weighted metrics: solar utilization (30%),
          grid independence (30%), energy sharing (20%), battery efficiency (10%), and cumulative reward (10%).
          Agents manage buildings with different demand profiles, so scores reflect both agent decisions and building characteristics.
        </p>
      </div>
    </div>
  );
}
