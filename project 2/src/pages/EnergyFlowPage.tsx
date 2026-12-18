import { Sun, Battery, Grid3x3, Building2, Zap, Workflow, ArrowRight, Orbit } from 'lucide-react';
import { useState } from 'react';
import type { SimulationStep } from '@/types';
import { Building2 as B2, GraduationCap, BookOpen, Home, FlaskConical } from 'lucide-react';

const BUILDING_META: Record<string, { icon: typeof B2; color: string }> = {
  'BLD-01': { icon: B2, color: 'text-violet-300' },
  'BLD-02': { icon: GraduationCap, color: 'text-violet-300' },
  'BLD-03': { icon: BookOpen, color: 'text-amber-400' },
  'BLD-04': { icon: Home, color: 'text-pink-300' },
  'BLD-05': { icon: FlaskConical, color: 'text-blue-400' },
};

import { MPCPlanPanel } from '@/components/MPCPlanPanel';
import { ModeIndicator } from '@/components/ModeIndicator';
import { OrbitalNetworkMap } from '@/components/OrbitalNetworkMap';
import type { MPCPlan } from '@/agents/mpc';
import type { LoadedMarlModel } from '@/agents/marlModel';

type FlowView = 'schematic' | 'orbital';
const VIEW_STORAGE_KEY = 'energy-flow-view';

function readStoredView(): FlowView {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === 'orbital' ? 'orbital' : 'schematic';
  } catch {
    return 'schematic';
  }
}

function storeView(view: FlowView) {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, view);
  } catch {
    // Storage can be unavailable in private browsing; the choice then lasts only this visit
  }
}

export function EnergyFlowPage({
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
  const [view, setView] = useState<FlowView>(readStoredView);

  const selectView = (next: FlowView) => {
    setView(next);
    storeView(next);
  };

  if (!currentStep) {
    return (
      <div className="flex items-center justify-center h-[60vh] text-white/45">
        <div className="text-center">
          <Workflow className="w-12 h-12 mx-auto mb-4 text-white/30" />
          <p className="text-lg">No energy flow data</p>
          <p className="text-sm mt-1">Start the simulation to see the campus energy map</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <ModeIndicator mode={mode} marlModel={marlModel} />
      <ViewToggle view={view} onChange={selectView} />
      {view === 'orbital' ? <OrbitalNetworkMap step={currentStep} /> : <CampusMap step={currentStep} />}
      <FlowSummary step={currentStep} />
      <MPCPlanPanel plan={mpcPlan} mode={mode} />
    </div>
  );
}

function ViewToggle({ view, onChange }: { view: FlowView; onChange: (v: FlowView) => void }) {
  const options: { value: FlowView; label: string; icon: typeof Workflow }[] = [
    { value: 'schematic', label: 'Schematic', icon: Workflow },
    { value: 'orbital', label: 'Orbital Network', icon: Orbit },
  ];
  return (
    <div className="inline-flex items-center gap-1 bg-white/[0.04] rounded-lg p-0.5 border border-white/[0.08]">
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = view === opt.value;
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-all ${
              active
                ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30'
                : 'text-white/45 hover:text-white/80 border border-transparent'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function CampusMap({ step }: { step: SimulationStep }) {
  // Layout: 5 buildings in a cluster arrangement
  // Office (top-left), Academic (top-right), Library (center), Hostel (bottom-left), Laboratory (bottom-right)
  const positions: Record<string, { x: number; y: number }> = {
    'BLD-01': { x: 150, y: 100 },
    'BLD-02': { x: 750, y: 100 },
    'BLD-03': { x: 450, y: 220 },
    'BLD-04': { x: 150, y: 340 },
    'BLD-05': { x: 750, y: 340 },
  };

  const gridPos = { x: 450, y: 420 };
  const solarPos = { x: 450, y: 30 };

  return (
    <div className="glass-card p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <Workflow className="w-5 h-5 text-violet-300" />
          <h3 className="text-sm font-medium text-white/90">Campus Energy Flow Map</h3>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400" /> Solar</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-blue-400" /> Battery</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-400" /> Grid</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-pink-400" /> Sharing</span>
        </div>
      </div>

      <div className="relative">
        <svg viewBox="0 0 900 480" className="w-full" style={{ maxHeight: '480px' }}>
          <defs>
            <marker id="map-amber" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6" fill="#fbbf24" opacity="0.7" />
            </marker>
            <marker id="map-red" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6" fill="#f87171" opacity="0.7" />
            </marker>
            <marker id="map-pink" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6" fill="#f0abfc" opacity="0.7" />
            </marker>
          </defs>

          {/* Background grid */}
          <pattern id="campusGrid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#111827" strokeWidth="0.5" opacity="0.5" />
          </pattern>
          <rect width="900" height="480" fill="url(#campusGrid)" />

          {/* Solar source */}
          <g>
            <circle cx={solarPos.x} cy={solarPos.y} r="24" fill="rgba(251,191,36,0.1)" stroke="#fbbf24" strokeWidth="1.5" />
            <text x={solarPos.x} y={solarPos.y + 5} textAnchor="middle" fill="#fbbf24" fontSize="11" fontWeight="600">
              {step.totalSolar.toFixed(0)}kW
            </text>
            <text x={solarPos.x} y={solarPos.y - 32} textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize="9">SOLAR</text>
          </g>

          {/* Grid node */}
          <g>
            <rect x={gridPos.x - 50} y={gridPos.y - 18} width="100" height="36" rx="8" fill="rgba(248,113,113,0.1)" stroke="#f87171" strokeWidth="1.5" />
            <text x={gridPos.x} y={gridPos.y + 4} textAnchor="middle" fill="#f87171" fontSize="10" fontWeight="600">
              GRID {step.totalGridImport.toFixed(1)}kW
            </text>
          </g>

          {/* Solar to building lines */}
          {step.buildings.map((b) => {
            const pos = positions[b.id];
            if (!pos) return null;
            const solarFlow = b.solarOutput;
            if (solarFlow < 0.1) return null;
            return (
              <line
                key={`solar-${b.id}`}
                x1={solarPos.x} y1={solarPos.y + 24}
                x2={pos.x} y2={pos.y - 24}
                stroke="#fbbf24"
                strokeWidth={Math.max(1, (solarFlow / 35) * 3)}
                strokeOpacity={Math.min(0.6, solarFlow / 30)}
                strokeDasharray="5 3"
                className="animate-flow-line"
                markerEnd="url(#map-amber)"
              />
            );
          })}

          {/* Building to grid lines */}
          {step.buildings.map((b) => {
            const pos = positions[b.id];
            if (!pos) return null;
            const gridFlow = b.gridImport;
            if (gridFlow < 0.1) return null;
            return (
              <line
                key={`grid-${b.id}`}
                x1={pos.x} y1={pos.y + 24}
                x2={gridPos.x} y2={gridPos.y - 18}
                stroke="#f87171"
                strokeWidth={Math.max(1, (gridFlow / 25) * 3)}
                strokeOpacity={Math.min(0.6, gridFlow / 20)}
                strokeDasharray="5 3"
                className="animate-flow-line"
                markerEnd="url(#map-red)"
              />
            );
          })}

          {/* Inter-building sharing */}
          {step.transfers.map((t, i) => {
            const fromPos = positions[t.fromId];
            const toPos = positions[t.toId];
            if (!fromPos || !toPos) return null;
            const midX = (fromPos.x + toPos.x) / 2;
            const midY = (fromPos.y + toPos.y) / 2 - 30;
            return (
              <g key={`share-${i}`}>
                <path
                  d={`M ${fromPos.x} ${fromPos.y} Q ${midX} ${midY} ${toPos.x} ${toPos.y}`}
                  fill="none"
                  stroke="#f0abfc"
                  strokeWidth={Math.max(1.5, (t.amount / 15) * 3)}
                  strokeOpacity="0.6"
                  strokeDasharray="5 3"
                  className="animate-flow-line"
                  markerEnd="url(#map-pink)"
                />
                <text x={midX} y={midY - 5} textAnchor="middle" fill="#f0abfc" fontSize="9" fontWeight="600">
                  {t.amount.toFixed(1)}kW
                </text>
              </g>
            );
          })}

          {/* Building nodes */}
          {step.buildings.map((b) => {
            const pos = positions[b.id];
            if (!pos) return null;
            const meta = BUILDING_META[b.id];
            const Icon = meta?.icon || Building2;
            const socPct = (b.battery.soc / b.battery.capacity) * 100;
            const isSharing = b.energySharedOut > 0.1 || b.energySharedIn > 0.1;
            const isImporting = b.gridImport > 0.1;

            return (
              <g key={b.id}>
                {/* Glow ring */}
                {isSharing && (
                  <circle cx={pos.x} cy={pos.y} r="32" fill="none" stroke="#f0abfc" strokeWidth="1" strokeOpacity="0.3" className="animate-pulse-glow" />
                )}
                {isImporting && (
                  <circle cx={pos.x} cy={pos.y} r="32" fill="none" stroke="#f87171" strokeWidth="1" strokeOpacity="0.3" className="animate-pulse-glow" />
                )}

                {/* Main node */}
                <circle
                  cx={pos.x} cy={pos.y} r="24"
                  fill="rgba(8,12,22,0.9)"
                  stroke={isSharing ? '#f0abfc' : isImporting ? '#f87171' : '#c4b5fd'}
                  strokeWidth="1.5"
                />

                {/* Label */}
                <text x={pos.x} y={pos.y - 3} textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="600">
                  {b.id.split('-')[1]}
                </text>
                <text x={pos.x} y={pos.y + 8} textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize="7">
                  {b.solarOutput.toFixed(0)}kW
                </text>

                {/* Name below */}
                <text x={pos.x} y={pos.y + 42} textAnchor="middle" fill="rgba(255,255,255,0.45)" fontSize="9">
                  {b.name}
                </text>
                <text x={pos.x} y={pos.y + 54} textAnchor="middle" fill="#60a5fa" fontSize="8">
                  SOC {socPct.toFixed(0)}%
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function FlowSummary({ step }: { step: SimulationStep }) {
  const items = [
    { label: 'Total Solar Generation', value: step.totalSolar, unit: 'kW', color: 'text-amber-400', icon: Sun },
    { label: 'Total Demand', value: step.totalDemand, unit: 'kW', color: 'text-violet-300', icon: Zap },
    { label: 'Grid Import', value: step.totalGridImport, unit: 'kW', color: 'text-red-400', icon: Grid3x3 },
    { label: 'Energy Shared', value: step.totalEnergyShared, unit: 'kW', color: 'text-pink-300', icon: ArrowRight },
    { label: 'Avg Battery SOC', value: step.avgBatterySoc, unit: '%', color: 'text-blue-400', icon: Battery },
    { label: 'Solar Utilization', value: step.solarUtilization, unit: '%', color: 'text-violet-300', icon: Sun },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div key={item.label} className="glass-card p-3">
            <Icon className={`w-4 h-4 ${item.color} mb-2`} />
            <div className={`text-lg font-bold ${item.color}`}>
              {item.value.toFixed(1)} <span className="text-xs">{item.unit}</span>
            </div>
            <div className="text-[10px] text-white/45 mt-0.5">{item.label}</div>
          </div>
        );
      })}
    </div>
  );
}
