import { Sun, Battery, Grid3x3, Building2, Zap, ArrowDown, ArrowRight } from 'lucide-react';
import type { SimulationStep } from '@/types';
import { useMemo } from 'react';

import { MPCPlanPanel } from '@/components/MPCPlanPanel';
import { ModeIndicator } from '@/components/ModeIndicator';
import { DataSourceBadge } from '@/components/DataSourceBadge';
import type { MPCPlan } from '@/agents/mpc';
import type { LoadedMarlModel } from '@/agents/marlModel';

export function LiveSimulation({
  currentStep,
  history,
  mpcPlan,
  mode,
  marlModel,
}: {
  currentStep: SimulationStep | null;
  history: SimulationStep[];
  mpcPlan: MPCPlan | null;
  mode: 'baseline' | 'marl' | 'mpc';
  marlModel: LoadedMarlModel | null;
}) {
  if (!currentStep) {
    return (
      <div className="flex items-center justify-center h-[60vh] text-white/45">
        <div className="text-center">
          <Zap className="w-12 h-12 mx-auto mb-4 text-white/30" />
          <p className="text-lg">No live data</p>
          <p className="text-sm mt-1">Start the simulation to see live energy flows</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between gap-3">
        <ModeIndicator mode={mode} marlModel={marlModel} />
        <DataSourceBadge variant="full" />
      </div>
      <EnergyFlowDiagram step={currentStep} />
      <BuildingDetailGrid step={currentStep} />
      <TransferLog history={history} />
      <MPCPlanPanel plan={mpcPlan} mode={mode} />
    </div>
  );
}

function EnergyFlowDiagram({ step }: { step: SimulationStep }) {
  const buildings = step.buildings;

  // Compute flow magnitudes for visual scaling
  const solarTotal = step.totalSolar;
  const gridTotal = step.totalGridImport;
  const sharingTotal = step.totalEnergyShared;

  return (
    <div className="glass-card p-6">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-sm font-medium text-white/80">Real-Time Energy Flow Diagram</h3>
        <div className="flex items-center gap-4 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400" /> Solar
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-400" /> Battery
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-400" /> Grid
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-pink-300" /> Sharing
          </span>
        </div>
      </div>

      {/* SVG Flow Diagram */}
      <div className="relative">
        <svg viewBox="0 0 1000 420" className="w-full" style={{ maxHeight: '420px' }}>
          <defs>
            <marker id="arrow-amber" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6" fill="#fbbf24" opacity="0.6" />
            </marker>
            <marker id="arrow-red" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6" fill="#f87171" opacity="0.6" />
            </marker>
            <marker id="arrow-pink" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6" fill="#f0abfc" opacity="0.6" />
            </marker>
          </defs>

          {/* Solar source node (top center) */}
          <g>
            <circle cx="500" cy="40" r="28" fill="rgba(251,191,36,0.1)" stroke="#fbbf24" strokeWidth="1.5" />
            <text x="500" y="46" textAnchor="middle" fill="#fbbf24" fontSize="12" fontWeight="600">
              {solarTotal.toFixed(0)}kW
            </text>
            <text x="500" y="85" textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize="10">SOLAR</text>
          </g>

          {/* Grid node (bottom center) */}
          <g>
            <rect x="440" y="370" width="120" height="40" rx="8" fill="rgba(248,113,113,0.1)" stroke="#f87171" strokeWidth="1.5" />
            <text x="500" y="395" textAnchor="middle" fill="#f87171" fontSize="11" fontWeight="600">
              GRID {gridTotal.toFixed(1)}kW
            </text>
          </g>

          {/* Building nodes */}
          {buildings.map((b, i) => {
            const total = buildings.length;
            const spacing = 900 / (total + 1);
            const x = 50 + spacing * (i + 1);
            const y = 200;
            const solarFlow = b.solarOutput;
            const gridFlow = b.gridImport;
            const socPct = (b.battery.soc / b.battery.capacity) * 100;

            // Solar -> Building line
            const solarOpacity = Math.min(1, solarFlow / 30);
            const solarWidth = Math.max(1, (solarFlow / 35) * 4);

            // Building -> Grid line
            const gridOpacity = Math.min(1, gridFlow / 20);
            const gridWidth = Math.max(1, (gridFlow / 25) * 4);

            return (
              <g key={b.id}>
                {/* Solar to building */}
                {solarFlow > 0.1 && (
                  <line
                    x1="500" y1="68" x2={x} y2={y - 25}
                    stroke="#fbbf24"
                    strokeWidth={solarWidth}
                    strokeOpacity={solarOpacity * 0.5}
                    strokeDasharray="6 4"
                    className="animate-flow-line"
                    markerEnd="url(#arrow-amber)"
                  />
                )}

                {/* Building to grid */}
                {gridFlow > 0.1 && (
                  <line
                    x1={x} y1={y + 25} x2="500" y2="370"
                    stroke="#f87171"
                    strokeWidth={gridWidth}
                    strokeOpacity={gridOpacity * 0.5}
                    strokeDasharray="6 4"
                    className="animate-flow-line"
                    markerEnd="url(#arrow-red)"
                  />
                )}

                {/* Building node */}
                <g>
                  <circle
                    cx={x} cy={y} r="26"
                    fill="rgba(167,139,250,0.08)"
                    stroke="#c4b5fd"
                    strokeWidth="1.5"
                    className={solarFlow > 0.1 ? 'animate-pulse-glow' : ''}
                  />
                  <text x={x} y={y - 2} textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="600">
                    {b.id.split('-')[1]}
                  </text>
                  <text x={x} y={y + 10} textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize="8">
                    {solarFlow.toFixed(0)}kW
                  </text>
                  <text x={x} y={y + 45} textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="9">
                    {b.name}
                  </text>
                  <text x={x} y={y + 57} textAnchor="middle" fill="#60a5fa" fontSize="8">
                    SOC {socPct.toFixed(0)}%
                  </text>
                </g>
              </g>
            );
          })}

          {/* Inter-building sharing lines */}
          {step.transfers.map((t, i) => {
            const fromB = buildings.find((b) => b.id === t.fromId);
            const toB = buildings.find((b) => b.id === t.toId);
            if (!fromB || !toB) return null;
            const fromIdx = buildings.indexOf(fromB);
            const toIdx = buildings.indexOf(toB);
            const total = buildings.length;
            const spacing = 900 / (total + 1);
            const x1 = 50 + spacing * (fromIdx + 1);
            const x2 = 50 + spacing * (toIdx + 1);
            const y = 200;
            const midX = (x1 + x2) / 2;
            const arcY = y - 50 - Math.abs(x2 - x1) * 0.15;

            return (
              <g key={`transfer-${i}`}>
                <path
                  d={`M ${x1} ${y - 26} Q ${midX} ${arcY} ${x2} ${y - 26}`}
                  fill="none"
                  stroke="#f0abfc"
                  strokeWidth={Math.max(1.5, (t.amount / 15) * 4)}
                  strokeOpacity="0.6"
                  strokeDasharray="6 4"
                  className="animate-flow-line"
                  markerEnd="url(#arrow-pink)"
                />
                <text
                  x={midX}
                  y={arcY - 5}
                  textAnchor="middle"
                  fill="#f0abfc"
                  fontSize="9"
                  fontWeight="600"
                >
                  {t.amount.toFixed(1)}kW
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Flow stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
        <FlowStat label="Solar → Buildings" value={solarTotal} unit="kW" color="text-amber-400" />
        <FlowStat label="Buildings → Grid" value={gridTotal} unit="kW" color="text-red-400" />
        <FlowStat label="Building ↔ Building" value={sharingTotal} unit="kW" color="text-pink-300" />
        <FlowStat label="Solar Utilization" value={step.solarUtilization} unit="%" color="text-violet-300" />
      </div>
    </div>
  );
}

function FlowStat({ label, value, unit, color }: { label: string; value: number; unit: string; color: string }) {
  return (
    <div className="bg-white/[0.04] rounded-lg p-3 border border-white/[0.08]">
      <div className={`text-lg font-bold ${color}`}>
        {value.toFixed(1)} <span className="text-xs">{unit}</span>
      </div>
      <div className="text-[10px] text-white/45 mt-0.5">{label}</div>
    </div>
  );
}

function BuildingDetailGrid({ step }: { step: SimulationStep }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
      {step.buildings.map((b) => {
        const socPct = (b.battery.soc / b.battery.capacity) * 100;
        const statusColor =
          b.agentStatus === 'SHARING' ? 'text-pink-200 bg-pink-500/15 border-pink-500/30'
          : b.agentStatus === 'IMPORTING' ? 'text-red-300 bg-red-500/15 border-red-500/30'
          : b.agentStatus === 'CHARGING' ? 'text-blue-300 bg-blue-500/15 border-blue-500/30'
          : b.agentStatus === 'DISCHARGING' ? 'text-violet-200 bg-violet-500/15 border-violet-500/30'
          : 'text-white/80 bg-white/[0.08] border-white/[0.1]';

        return (
          <div key={b.id} className="glass-card glass-card-hover p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-xs font-semibold text-white/90">{b.id}</div>
                <div className="text-[10px] text-white/45">{b.name}</div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border ${statusColor}`}>
                {b.agentStatus}
              </span>
            </div>

            {/* Solar */}
            <div className="flex items-center gap-2 mb-2">
              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <div className="flex-1">
                <div className="h-1.5 bg-white/[0.05] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, (b.solarOutput / 35) * 100)}%` }}
                  />
                </div>
              </div>
              <span className="text-xs text-amber-400 w-14 text-right">{b.solarOutput.toFixed(1)}kW</span>
            </div>

            {/* Demand */}
            <div className="flex items-center gap-2 mb-2">
              <Zap className="w-3.5 h-3.5 text-violet-200 shrink-0" />
              <div className="flex-1">
                <div className="h-1.5 bg-white/[0.05] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-violet-400 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, (b.demand / 15) * 100)}%` }}
                  />
                </div>
              </div>
              <span className="text-xs text-violet-200 w-14 text-right">{b.demand.toFixed(1)}kW</span>
            </div>

            {/* Battery */}
            <div className="flex items-center gap-2 mb-2">
              <Battery className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <div className="flex-1">
                <div className="h-1.5 bg-white/[0.05] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-400 rounded-full transition-all duration-500"
                    style={{ width: `${socPct}%` }}
                  />
                </div>
              </div>
              <span className="text-xs text-blue-400 w-14 text-right">{socPct.toFixed(0)}%</span>
            </div>

            {/* Grid */}
            {b.gridImport > 0.1 && (
              <div className="flex items-center gap-2 mb-2">
                <Grid3x3 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span className="text-xs text-red-400">Import: {b.gridImport.toFixed(1)}kW</span>
              </div>
            )}

            {/* Sharing */}
            {b.energySharedOut > 0.1 && (
              <div className="flex items-center gap-2 mb-2">
                <ArrowRight className="w-3.5 h-3.5 text-pink-300 shrink-0" />
                <span className="text-xs text-pink-300">Sharing: {b.energySharedOut.toFixed(1)}kW</span>
              </div>
            )}
            {b.energySharedIn > 0.1 && (
              <div className="flex items-center gap-2 mb-2">
                <ArrowDown className="w-3.5 h-3.5 text-pink-300 shrink-0" />
                <span className="text-xs text-pink-300">Receiving: {b.energySharedIn.toFixed(1)}kW</span>
              </div>
            )}

            {/* Action */}
            <div className="mt-3 pt-2 border-t border-white/[0.08]">
              <div className="text-[10px] text-white/45 mb-1">Current Action</div>
              <div className="text-xs text-white/80">{b.actionDescription}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TransferLog({ history }: { history: SimulationStep[] }) {
  const recentTransfers = useMemo(() => {
    const transfers: { from: string; to: string; amount: number; time: string }[] = [];
    for (let i = history.length - 1; i >= 0 && transfers.length < 20; i--) {
      const step = history[i];
      for (const t of step.transfers) {
        transfers.push({
          from: t.fromId,
          to: t.toId,
          amount: t.amount,
          time: step.timestamp,
        });
      }
    }
    return transfers;
  }, [history]);

  if (recentTransfers.length === 0) {
    return (
      <div className="glass-card p-5">
        <h3 className="text-sm font-medium text-white/80 mb-3">Energy Sharing Log</h3>
        <div className="text-sm text-white/45 text-center py-4">
          No energy transfers yet. Switch to MARL mode and run the simulation to see cooperative energy sharing.
        </div>
      </div>
    );
  }

  return (
    <div className="glass-card p-5">
      <h3 className="text-sm font-medium text-white/80 mb-3">Energy Sharing Log (Recent)</h3>
      <div className="space-y-1.5 max-h-48 overflow-y-auto scrollbar-thin">
        {recentTransfers.map((t, i) => (
          <div key={i} className="flex items-center gap-3 text-xs bg-white/[0.03] rounded-lg px-3 py-2">
            <span className="text-white/45 font-mono">{t.time}</span>
            <span className="text-pink-300">{t.from}</span>
            <ArrowRight className="w-3 h-3 text-white/30" />
            <span className="text-pink-300">{t.to}</span>
            <span className="text-white/80 ml-auto">{t.amount.toFixed(2)} kW</span>
          </div>
        ))}
      </div>
    </div>
  );
}
