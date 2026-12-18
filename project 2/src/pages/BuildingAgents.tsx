import { Bot, Sun, Zap, Battery, Grid3x3, ArrowRight, Brain, Network } from 'lucide-react';
import type { SimulationStep } from '@/types';

export function BuildingAgents({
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
          <Bot className="w-12 h-12 mx-auto mb-4 text-white/30" />
          <p className="text-lg">No agent data</p>
          <p className="text-sm mt-1">Start the simulation to see agent states</p>
        </div>
      </div>
    );
  }

  // Coordination panel: show active transfers
  const activeTransfers = currentStep.transfers;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="glass-card p-5">
        <div className="flex items-center gap-3 mb-1">
          <Brain className="w-5 h-5 text-violet-300" />
          <h2 className="text-lg font-semibold text-white/90">Cooperative MARL Agent Network</h2>
        </div>
        <p className="text-sm text-white/45">
          Each building has an independent AI agent that observes local energy state and coordinates with other agents to optimize cluster-wide energy usage.
        </p>
      </div>

      {/* Coordination Panel */}
      <div className="glass-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Network className="w-4 h-4 text-pink-300" />
          <h3 className="text-sm font-medium text-white/80">Cluster Coordination Panel</h3>
        </div>
        {activeTransfers.length > 0 ? (
          <div className="space-y-2">
            {activeTransfers.map((t, i) => {
              const fromB = currentStep.buildings.find((b) => b.id === t.fromId);
              const toB = currentStep.buildings.find((b) => b.id === t.toId);
              return (
                <div key={i} className="flex items-center gap-4 bg-pink-500/5 border border-pink-500/20 rounded-lg p-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-white/45">Agent</span>
                    <span className="text-sm text-pink-200 font-medium">{fromB?.agentLabel}</span>
                    <span className="text-xs text-white/45">({t.fromId})</span>
                  </div>
                  <div className="flex-1 flex items-center justify-center gap-2">
                    <ArrowRight className="w-4 h-4 text-pink-300" />
                    <span className="text-sm text-pink-200 font-medium">{t.amount.toFixed(1)} kW</span>
                    <ArrowRight className="w-4 h-4 text-pink-300" />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-white/45">Agent</span>
                    <span className="text-sm text-pink-200 font-medium">{toB?.agentLabel}</span>
                    <span className="text-xs text-white/45">({t.toId})</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-sm text-white/45 text-center py-3">
            No active coordination transfers. Agents are managing locally.
          </div>
        )}
      </div>

      {/* Agent Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {currentStep.buildings.map((b) => (
          <AgentCard key={b.id} building={b} allBuildings={currentStep.buildings} />
        ))}
      </div>
    </div>
  );
}

function AgentCard({
  building: b,
  allBuildings,
}: {
  building: SimulationStep['buildings'][0];
  allBuildings: SimulationStep['buildings'];
}) {
  const socPct = (b.battery.soc / b.battery.capacity) * 100;
  const surplus = b.solarOutput - b.demand;

  // Observation data
  const obs = [
    { label: 'Time', value: `${b.id} · ${b.name}`, highlight: true },
    { label: 'Solar Gen', value: `${b.solarOutput.toFixed(2)} kW` },
    { label: 'Demand', value: `${b.demand.toFixed(2)} kW` },
    { label: 'Battery SOC', value: `${socPct.toFixed(1)}%` },
    { label: 'Surplus/Deficit', value: `${surplus >= 0 ? '+' : ''}${surplus.toFixed(2)} kW`, color: surplus >= 0 ? 'text-violet-400' : 'text-red-400' },
    { label: 'Grid Import', value: `${b.gridImport.toFixed(2)} kW`, color: b.gridImport > 0.1 ? 'text-red-400' : 'text-white/55' },
    { label: 'Energy Shared Out', value: `${b.energySharedOut.toFixed(2)} kW`, color: b.energySharedOut > 0.1 ? 'text-pink-300' : 'text-white/55' },
    { label: 'Energy Shared In', value: `${b.energySharedIn.toFixed(2)} kW`, color: b.energySharedIn > 0.1 ? 'text-pink-300' : 'text-white/55' },
  ];

  // Recent actions from history
  const recentActions = allBuildings.length > 0 ? [] : [];

  return (
    <div className="glass-card glass-card-hover p-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-400/15 to-violet-400/15 border border-violet-400/20 flex items-center justify-center">
            <Bot className="w-5 h-5 text-violet-300" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white/90">{b.agentLabel}</div>
            <div className="text-xs text-white/45">{b.id} · {b.type}</div>
          </div>
        </div>
        <span
          className={`text-[10px] px-2 py-1 rounded-full border ${
            b.agentStatus === 'SHARING' ? 'text-pink-200 bg-pink-500/15 border-pink-500/30'
            : b.agentStatus === 'IMPORTING' ? 'text-red-300 bg-red-500/15 border-red-500/30'
            : b.agentStatus === 'CHARGING' ? 'text-blue-300 bg-blue-500/15 border-blue-500/30'
            : b.agentStatus === 'DISCHARGING' ? 'text-violet-200 bg-violet-500/15 border-violet-500/30'
            : 'text-white/80 bg-white/[0.08] border-white/[0.1]'
          }`}
        >
          {b.agentStatus}
        </span>
      </div>

      {/* Observation */}
      <div className="mb-4">
        <div className="text-[10px] text-white/45 uppercase tracking-wider mb-2">Observation / State</div>
        <div className="grid grid-cols-2 gap-2">
          {obs.map((o) => (
            <div key={o.label} className="flex justify-between text-xs bg-white/[0.03] rounded px-2 py-1.5">
              <span className="text-white/45">{o.label}</span>
              <span className={`font-mono ${o.color || 'text-white/80'}`}>{o.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Action */}
      <div className="mb-4">
        <div className="text-[10px] text-white/45 uppercase tracking-wider mb-2">Selected Action</div>
        <div className="bg-violet-500/5 border border-violet-500/20 rounded-lg px-3 py-2">
          <div className="text-sm text-violet-200">{b.actionDescription}</div>
          <div className="text-[10px] text-white/45 mt-1">Action type: {b.action}</div>
        </div>
      </div>

      {/* Reward */}
      <div className="flex items-center justify-between bg-white/[0.03] rounded-lg px-3 py-2">
        <div>
          <div className="text-[10px] text-white/45">Step Reward</div>
          <div className={`text-sm font-mono ${b.reward >= 0 ? 'text-violet-400' : 'text-red-400'}`}>
            {b.reward >= 0 ? '+' : ''}{b.reward.toFixed(3)}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] text-white/45">Cumulative</div>
          <div className={`text-sm font-mono ${b.cumulativeReward >= 0 ? 'text-violet-400' : 'text-red-400'}`}>
            {b.cumulativeReward >= 0 ? '+' : ''}{b.cumulativeReward.toFixed(2)}
          </div>
        </div>
      </div>

      {recentActions.length > 0 && (
        <div className="mt-3">
          <div className="text-[10px] text-white/45 uppercase tracking-wider mb-1">Recent Actions</div>
          <div className="text-xs text-white/55">{recentActions.join(' → ')}</div>
        </div>
      )}
    </div>
  );
}
