import { Play, Pause, RotateCcw, Zap, Calendar, Gauge } from 'lucide-react';
import type { SimulationSpeed } from '@/hooks/useSimulation';
import { MODE_DETAILS } from '@/components/ModeIndicator';

const SPEEDS: SimulationSpeed[] = [0.5, 1, 2, 5, 10];

export function TopBar({
  simTime,
  dayCount,
  isRunning,
  speed,
  mode,
  mpcReady,
  onStart,
  onPause,
  onReset,
  onSpeedChange,
  onModeChange,
  isDemoRunning,
}: {
  simTime: string;
  dayCount: number;
  isRunning: boolean;
  speed: SimulationSpeed;
  mode: 'baseline' | 'marl' | 'mpc';
  mpcReady: boolean;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onSpeedChange: (s: SimulationSpeed) => void;
  onModeChange: (m: 'baseline' | 'marl' | 'mpc') => void;
  isDemoRunning: boolean;
}) {
  return (
    <header className="h-16 sticky top-0 z-20 border-b border-violet-400/15 bg-black/85 backdrop-blur-xl flex items-center justify-between px-6 shadow-[0_8px_30px_rgba(139,92,246,0.06)]">
      {/* Left: status */}
      <div className="flex items-center gap-5">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              isRunning || isDemoRunning ? 'bg-violet-400 animate-pulse-glow' : 'bg-white/30'
            }`}
          />
          <span className="text-xs font-semibold text-violet-200/80">
            {isRunning || isDemoRunning ? 'SIMULATION RUNNING' : 'SIMULATION PAUSED'}
          </span>
        </div>

        <div className="h-5 w-px bg-white/10" />

        <div className="flex items-center gap-2 text-sm">
          <Calendar className="w-4 h-4 text-white/40" />
          <span className="text-white/90 font-mono">
            Day {dayCount} · {simTime}
          </span>
        </div>

        <div className="h-5 w-px bg-white/10" />

        {/* Mode toggle — 3-way */}
        <div className="flex items-center gap-1 bg-black/50 rounded-lg p-0.5 border border-violet-400/20">
          <button
            onClick={() => onModeChange('baseline')}
            className={`px-3 py-1 text-xs rounded-md transition-all ${
              mode === 'baseline'
                ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30'
                : 'text-white/45 hover:text-white/75 border border-transparent'
            }`}
          >
            Baseline
          </button>
          <button
            onClick={() => onModeChange('marl')}
            className={`px-3 py-1 text-xs rounded-md transition-all ${
              mode === 'marl'
                ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30'
                : 'text-white/45 hover:text-white/75 border border-transparent'
            }`}
          >
            MARL
          </button>
          <button
            onClick={() => onModeChange('mpc')}
            className={`px-3 py-1 text-xs rounded-md transition-all flex items-center gap-1 ${
              mode === 'mpc'
                ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30'
                : 'text-white/45 hover:text-white/75 border border-transparent'
            }`}
          >
            <Zap className="w-3 h-3" />
            MPC
          </button>
        </div>

        <div className="hidden xl:flex items-center gap-3 min-w-0">
          <span className="text-xs text-white/40 truncate max-w-[300px]">{MODE_DETAILS[mode].description}</span>
          {mode === 'mpc' && !mpcReady && (
            <span className="text-xs text-amber-300 whitespace-nowrap">Optimizer loading, baseline rules in use</span>
          )}
        </div>
      </div>

      {/* Right: controls */}
      <div className="flex items-center gap-3">
        {/* Speed control */}
        <div className="flex items-center gap-1.5">
          <Gauge className="w-4 h-4 text-white/40" />
          {SPEEDS.map((s) => (
            <button
              key={s}
              onClick={() => onSpeedChange(s)}
              className={`px-2 py-0.5 text-xs rounded transition-all ${
                speed === s
                  ? 'bg-violet-500/15 text-violet-200 border border-violet-500/25'
                  : 'text-white/45 hover:text-white/75 border border-transparent'
              }`}
            >
              {s}×
            </button>
          ))}
        </div>

        <div className="h-5 w-px bg-white/10" />
        <button
          onClick={isRunning ? onPause : onStart}
          disabled={isDemoRunning}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-all disabled:opacity-40 ${
            isRunning
              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
              : 'bg-violet-500/15 text-violet-300 border border-violet-500/30 hover:bg-violet-500/25'
          }`}
        >
          {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          {isRunning ? 'Pause' : 'Start'}
        </button>

        {/* Reset */}
        <button
          onClick={onReset}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm bg-white/[0.04] text-white/55 border border-white/[0.08] hover:bg-white/[0.08] hover:text-white/85 transition-all"
        >
          <RotateCcw className="w-4 h-4" />
          Reset
        </button>
      </div>
    </header>
  );
}
