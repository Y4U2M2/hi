import { Workflow } from 'lucide-react';
import type { BuildingState, SimulationStep } from '@/types';

const VIEW = { width: 900, height: 560 };
const CORE = { x: 450, y: 280 };
const RING = { x: 260, y: 170 };
const SOLAR_POS = { x: 90, y: 280 };
const GRID_POS = { x: 810, y: 280 };
const FLOW_THRESHOLD_KW = 0.1;

const COLORS = {
  solar: '#fbbf24',
  grid: '#f87171',
  sharing: '#c4b5fd',
  idle: 'rgba(255,255,255,0.3)',
  soc: '#60a5fa',
};

type Point = { x: number; y: number };

function ringPosition(index: number, count: number): Point {
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
  return {
    x: CORE.x + RING.x * Math.cos(angle),
    y: CORE.y + RING.y * Math.sin(angle),
  };
}

function nodeRadiusFor(count: number): number {
  if (count <= 6) return 34;
  if (count <= 12) return 26;
  return 20;
}

function linkGeometry(from: Point, to: Point, bend: number) {
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const controlX = midX + (CORE.x - midX) * bend;
  const controlY = midY + (CORE.y - midY) * bend;
  return {
    d: `M ${from.x} ${from.y} Q ${controlX} ${controlY} ${to.x} ${to.y}`,
    label: {
      x: (from.x + 2 * controlX + to.x) / 4,
      y: (from.y + 2 * controlY + to.y) / 4,
    },
  };
}

function buildingStatus(b: BuildingState): 'sharing' | 'importing' | 'idle' {
  if (b.energySharedOut > FLOW_THRESHOLD_KW || b.energySharedIn > FLOW_THRESHOLD_KW) return 'sharing';
  if (b.gridImport > FLOW_THRESHOLD_KW) return 'importing';
  return 'idle';
}

const STATUS_COLOR = {
  sharing: COLORS.sharing,
  importing: COLORS.grid,
  idle: COLORS.idle,
};

function linkWidth(kw: number): number {
  return Math.min(6, Math.max(1.5, kw / 6));
}

function particleDuration(kw: number): number {
  return Math.min(3.2, Math.max(1.2, 3.2 - kw / 12));
}

function FlowParticles({ path, color, duration }: { path: string; color: string; duration: number }) {
  const PARTICLES = 2;
  return (
    <>
      {Array.from({ length: PARTICLES }, (_, i) => (
        <circle key={i} r={3.5} fill={color} filter="url(#orbital-glow)">
          <animateMotion
            dur={`${duration}s`}
            repeatCount="indefinite"
            path={path}
            begin={`${-(duration * i) / PARTICLES}s`}
          />
        </circle>
      ))}
    </>
  );
}

export function OrbitalNetworkMap({ step }: { step: SimulationStep }) {
  const buildings = step.buildings;
  const count = buildings.length;
  const nodeR = nodeRadiusFor(count);
  const positions = new Map<string, Point>();
  buildings.forEach((b, i) => positions.set(b.id, ringPosition(i, count)));

  const solarLinks = buildings.flatMap((b) => {
    const pos = positions.get(b.id);
    if (!pos || b.solarOutput <= FLOW_THRESHOLD_KW) return [];
    return [{ id: b.id, kw: b.solarOutput, geo: linkGeometry(SOLAR_POS, pos, 0.25) }];
  });

  const gridLinks = buildings.flatMap((b) => {
    const pos = positions.get(b.id);
    if (!pos || b.gridImport <= FLOW_THRESHOLD_KW) return [];
    return [{ id: b.id, kw: b.gridImport, geo: linkGeometry(GRID_POS, pos, 0.25) }];
  });

  const shareLinks = step.transfers.flatMap((t, i) => {
    const from = positions.get(t.fromId);
    const to = positions.get(t.toId);
    if (!from || !to) return [];
    return [{ key: `${t.fromId}-${t.toId}-${i}`, kw: t.amount, geo: linkGeometry(from, to, 0.5) }];
  });

  return (
    <div className="glass-card p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Workflow className="w-5 h-5 text-violet-300" />
          <h3 className="text-sm font-medium text-white/90">Orbital Energy Network</h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-white/55">
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400" /> Solar flow</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-400" /> Grid import</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-violet-400" /> Sharing</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-white/30" /> Idle</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} className="w-full h-auto" role="img" aria-label="Campus energy network">
        <defs>
          <filter id="orbital-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <radialGradient id="orbital-core-glow">
            <stop offset="0%" stopColor="#c4b5fd" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#c4b5fd" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="orbital-halo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c4b5fd" />
            <stop offset="100%" stopColor="#a78bfa" />
          </linearGradient>
        </defs>

        <circle cx={CORE.x} cy={CORE.y} r={150} fill="url(#orbital-core-glow)" />

        {solarLinks.map((l) => (
          <g key={`solar-${l.id}`}>
            <path d={l.geo.d} fill="none" stroke={COLORS.solar} strokeWidth={linkWidth(l.kw)} strokeOpacity={0.35} />
            <FlowParticles path={l.geo.d} color={COLORS.solar} duration={particleDuration(l.kw)} />
          </g>
        ))}

        {gridLinks.map((l) => (
          <g key={`grid-${l.id}`}>
            <path d={l.geo.d} fill="none" stroke={COLORS.grid} strokeWidth={linkWidth(l.kw)} strokeOpacity={0.35} />
            <FlowParticles path={l.geo.d} color={COLORS.grid} duration={particleDuration(l.kw)} />
          </g>
        ))}

        {shareLinks.map((l) => (
          <g key={l.key}>
            <path d={l.geo.d} fill="none" stroke={COLORS.sharing} strokeWidth={linkWidth(l.kw)} strokeOpacity={0.4} />
            <FlowParticles path={l.geo.d} color={COLORS.sharing} duration={particleDuration(l.kw)} />
            <text x={l.geo.label.x} y={l.geo.label.y - 6} textAnchor="middle" fill={COLORS.sharing} fontSize="11" fontWeight="600">
              {l.kw.toFixed(1)} kW
            </text>
          </g>
        ))}

        <g
          className="animate-spin-slow"
          style={{ transformOrigin: `${CORE.x}px ${CORE.y}px`, transformBox: 'view-box' }}
        >
          <circle cx={CORE.x} cy={CORE.y} r={100} fill="none" stroke="url(#orbital-halo)" strokeWidth={2} strokeDasharray="28 16" opacity={0.6} />
        </g>
        <circle cx={CORE.x} cy={CORE.y} r={78} fill="rgba(8,12,22,0.95)" stroke="#c4b5fd" strokeOpacity={0.5} strokeWidth={1.5} />
        <text x={CORE.x} y={CORE.y - 40} textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize="10" fontWeight="600" letterSpacing="2">CAMPUS CORE</text>
        <CoreTotal y={CORE.y - 14} label="Solar" value={step.totalSolar} color={COLORS.solar} />
        <CoreTotal y={CORE.y + 4} label="Demand" value={step.totalDemand} color="#c4b5fd" />
        <CoreTotal y={CORE.y + 22} label="Grid" value={step.totalGridImport} color={COLORS.grid} />
        <CoreTotal y={CORE.y + 40} label="Shared" value={step.totalEnergyShared} color={COLORS.sharing} />

        <EndpointNode pos={SOLAR_POS} r={34} label="SOLAR" value={`${step.totalSolar.toFixed(0)} kW`} color={COLORS.solar} />
        <EndpointNode pos={GRID_POS} r={34} label="GRID" value={`${step.totalGridImport.toFixed(0)} kW`} color={COLORS.grid} />

        {buildings.map((b) => {
          const pos = positions.get(b.id);
          if (!pos) return null;
          const status = buildingStatus(b);
          const color = STATUS_COLOR[status];
          const socPct = b.battery.capacity > 0 ? (b.battery.soc / b.battery.capacity) * 100 : 0;
          return (
            <g key={b.id}>
              {status !== 'idle' && (
                <circle cx={pos.x} cy={pos.y} r={nodeR + 8} fill="none" stroke={color} strokeWidth={1.5} strokeOpacity={0.4} className="animate-pulse-glow" />
              )}
              <circle cx={pos.x} cy={pos.y} r={nodeR} fill="rgba(8,12,22,0.95)" stroke={color} strokeWidth={1.5} />
              <text x={pos.x} y={pos.y + 4} textAnchor="middle" fill="#ffffff" fontSize={nodeR > 22 ? 13 : 11} fontWeight="600">
                {b.id.split('-')[1]}
              </text>
              <text x={pos.x} y={pos.y + nodeR + 16} textAnchor="middle" fill="rgba(255,255,255,0.7)" fontSize="11" fontWeight="600">
                {b.name}
              </text>
              <text x={pos.x} y={pos.y + nodeR + 30} textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize="10">
                {b.solarOutput.toFixed(0)} kW solar
              </text>
              <text x={pos.x} y={pos.y + nodeR + 43} textAnchor="middle" fill={COLORS.soc} fontSize="10">
                SOC {socPct.toFixed(0)}%
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function CoreTotal({ y, label, value, color }: { y: number; label: string; value: number; color: string }) {
  return (
    <text x={CORE.x} y={y} textAnchor="middle" fontSize="12">
      <tspan fill="rgba(255,255,255,0.45)">{label} </tspan>
      <tspan fill={color} fontWeight="700">{value.toFixed(1)} kW</tspan>
    </text>
  );
}

function EndpointNode({ pos, r, label, value, color }: { pos: Point; r: number; label: string; value: string; color: string }) {
  return (
    <g>
      <circle cx={pos.x} cy={pos.y} r={r} fill="rgba(8,12,22,0.95)" stroke={color} strokeWidth={1.5} />
      <text x={pos.x} y={pos.y + 4} textAnchor="middle" fill={color} fontSize="11" fontWeight="700">{value}</text>
      <text x={pos.x} y={pos.y + r + 16} textAnchor="middle" fill="rgba(255,255,255,0.55)" fontSize="10" fontWeight="600" letterSpacing="1">{label}</text>
    </g>
  );
}
