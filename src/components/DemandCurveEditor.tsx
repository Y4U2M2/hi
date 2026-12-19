import { useState, useRef, useCallback, useMemo } from 'react';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine,
} from 'recharts';
import { Clock, Calendar, RotateCcw, Sparkles, Database, Sigma, PenLine } from 'lucide-react';
import type { BuildingConfig, DemandSchedule, DemandPresetName, DemandSource } from '@/types';
import { DEMAND_PRESETS, generateDefaultSchedule, realDemandCurve, typePeak } from '@/simulation/config';
import { showToast } from '@/components/Toast';

interface Props {
  building: BuildingConfig;
  onChange: (patch: Partial<BuildingConfig>) => void;
}

type DayMode = 'weekday' | 'weekend';

export function DemandCurveEditor({ building, onChange }: Props) {
  const demand = building.demand ?? {
    customSchedule: undefined,
    weekendSchedule: undefined,
    intensityMultiplier: 1,
    hasWeekendProfile: false,
  };

  const [dayMode, setDayMode] = useState<DayMode>('weekday');
  const svgRef = useRef<SVGSVGElement | null>(null);

  const source: DemandSource = demand.demandSource ?? (demand.customSchedule ? 'custom' : 'real');
  const isCustom = source === 'custom';

  const setSource = (next: DemandSource) => {
    const patch: Partial<typeof demand> = { demandSource: next };
    if (next === 'custom' && !(demand.customSchedule && demand.customSchedule.length === 24)) {
      patch.customSchedule = generateDefaultSchedule(building.type);
    }
    onChange({ demand: { ...demand, ...patch } });
    showToast(
      next === 'real'
        ? 'Using the real UCI load profile for this building type'
        : next === 'builtin'
          ? 'Using the built-in mathematical curve'
          : 'Editing a fully custom schedule',
      'info'
    );
  };

  const scaledRealCurve = useMemo<(day: DayMode) => DemandSchedule | null>(() => {
    return (day) => {
      const real = realDemandCurve(building.type, day);
      if (!real) return null;
      const peak = typePeak(building.type);
      const scale = real.peakKw > 0 ? peak / real.peakKw : 1;
      return real.curve.map((v) => parseFloat((v * scale).toFixed(2)));
    };
  }, [building.type]);

  // The curve this building actually runs on, per day type
  const weekdaySchedule = useMemo<DemandSchedule>(() => {
    if (source === 'custom' && demand.customSchedule && demand.customSchedule.length === 24) return demand.customSchedule;
    if (source === 'real') return scaledRealCurve('weekday') ?? generateDefaultSchedule(building.type);
    return generateDefaultSchedule(building.type);
  }, [source, demand.customSchedule, building.type, scaledRealCurve]);

  const weekendSchedule = useMemo<DemandSchedule>(() => {
    if (source === 'custom' && demand.weekendSchedule && demand.weekendSchedule.length === 24) return demand.weekendSchedule;
    if (source === 'custom') return DEMAND_PRESETS.weekend_reduced.generate(weekdaySchedule);
    if (source === 'real') return scaledRealCurve('weekend') ?? DEMAND_PRESETS.weekend_reduced.generate(weekdaySchedule);
    return DEMAND_PRESETS.weekend_reduced.generate(weekdaySchedule);
  }, [source, demand.weekendSchedule, weekdaySchedule, scaledRealCurve]);

  const activeSchedule = dayMode === 'weekday' ? weekdaySchedule : weekendSchedule;

  const updateSchedule = (schedule: DemandSchedule, mode: DayMode) => {
    const patch = mode === 'weekday'
      ? { customSchedule: schedule }
      : { weekendSchedule: schedule };
    onChange({
      demand: { ...demand, ...patch },
    });
  };

  const applyPreset = (preset: DemandPresetName) => {
    const base = generateDefaultSchedule(building.type);
    const generated = DEMAND_PRESETS[preset].generate(base);
    if (dayMode === 'weekday') {
      updateSchedule(generated, 'weekday');
    } else {
      updateSchedule(generated, 'weekend');
      onChange({ demand: { ...demand, weekendSchedule: generated, hasWeekendProfile: true } });
    }
    showToast(`Applied ${DEMAND_PRESETS[preset].label} to ${dayMode} schedule`, 'success');
  };

  const resetSchedule = () => {
    const base = generateDefaultSchedule(building.type);
    if (dayMode === 'weekday') {
      onChange({ demand: { ...demand, customSchedule: base } });
    } else {
      onChange({ demand: { ...demand, weekendSchedule: base, hasWeekendProfile: false } });
    }
    showToast(`${dayMode === 'weekday' ? 'Weekday' : 'Weekend'} schedule reset to type default`, 'info');
  };

  const toggleWeekendProfile = (enabled: boolean) => {
    if (enabled) {
      const wknd = demand.weekendSchedule ?? DEMAND_PRESETS.weekend_reduced.generate(weekdaySchedule);
      onChange({ demand: { ...demand, hasWeekendProfile: true, weekendSchedule: wknd } });
    } else {
      onChange({ demand: { ...demand, hasWeekendProfile: false } });
    }
  };

  // SVG drag interaction
  const handleSvgInteraction = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hour = Math.round((x / rect.width) * 23);
    if (hour < 0 || hour > 23) return;
    const maxDemand = Math.max(...activeSchedule, 30);
    const kW = Math.max(0.5, Math.min(maxDemand * 1.5, ((rect.height - y) / rect.height) * maxDemand * 1.2));
    const rounded = parseFloat(kW.toFixed(1));
    const newSchedule = [...activeSchedule];
    newSchedule[hour] = rounded;
    updateSchedule(newSchedule, dayMode);
  }, [activeSchedule, dayMode, updateSchedule]);

  const chartData = useMemo(() => {
    return activeSchedule.map((kW, h) => ({
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      kW: parseFloat(kW.toFixed(1)),
    }));
  }, [activeSchedule]);

  const totalDailyKwh = useMemo(() => {
    return activeSchedule.reduce((sum, kW) => sum + kW, 0);
  }, [activeSchedule]);

  const peakDemand = useMemo(() => {
    return Math.max(...activeSchedule);
  }, [activeSchedule]);

  const peakHour = useMemo(() => {
    return activeSchedule.indexOf(peakDemand);
  }, [activeSchedule, peakDemand]);

  const maxChartVal = Math.max(...activeSchedule, 30) * 1.15;

  return (
    <div className="rounded-xl border border-white/[0.1] bg-black/50 p-4 mt-3 space-y-4">
      {/* Header with mode toggle */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Clock className="w-4 h-4 text-violet-300" />
          <span className="text-sm font-medium text-white/90">Demand Schedule Editor</span>
          <span className="text-xs text-white/45">({building.name})</span>
        </div>
        <div className="flex items-center gap-1 bg-white/[0.04] rounded-lg p-0.5 border border-white/[0.08]">
          <button
            onClick={() => setDayMode('weekday')}
            className={`px-3 py-1 text-xs rounded-md transition-all flex items-center gap-1.5 ${
              dayMode === 'weekday'
                ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30'
                : 'text-white/45 hover:text-white/80 border border-transparent'
            }`}
          >
            <Calendar className="w-3 h-3" />
            Weekday
          </button>
          <button
            onClick={() => {
              if (!demand.hasWeekendProfile) toggleWeekendProfile(true);
              setDayMode('weekend');
            }}
            className={`px-3 py-1 text-xs rounded-md transition-all flex items-center gap-1.5 ${
              dayMode === 'weekend'
                ? 'bg-pink-500/20 text-pink-200 border border-pink-500/30'
                : 'text-white/45 hover:text-white/80 border border-transparent'
            }`}
          >
            <Calendar className="w-3 h-3" />
            Weekend
          </button>
        </div>
      </div>

      {/* Demand source switch */}
      <div>
        <div className="text-xs text-white/55 mb-1.5">Demand Data Source</div>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setSource('real')}
            className={`px-2.5 py-1 text-xs rounded-lg border transition-all flex items-center gap-1.5 ${
              source === 'real'
                ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/30'
                : 'bg-white/[0.04] border-white/[0.08] text-white/55 hover:text-white/80'
            }`}
            title="Real 24-hour load profile averaged from the UCI ElectricityLoadDiagrams20112014 dataset"
          >
            <Database className="w-3 h-3" />
            Real UCI profile
          </button>
          <button
            onClick={() => setSource('builtin')}
            className={`px-2.5 py-1 text-xs rounded-lg border transition-all flex items-center gap-1.5 ${
              source === 'builtin'
                ? 'bg-sky-500/15 text-sky-200 border-sky-500/30'
                : 'bg-white/[0.04] border-white/[0.08] text-white/55 hover:text-white/80'
            }`}
            title="Built-in mathematical demand curve for this building type"
          >
            <Sigma className="w-3 h-3" />
            Built-in curve
          </button>
          <button
            onClick={() => setSource('custom')}
            className={`px-2.5 py-1 text-xs rounded-lg border transition-all flex items-center gap-1.5 ${
              isCustom
                ? 'bg-violet-500/15 text-violet-200 border-violet-500/30'
                : 'bg-white/[0.04] border-white/[0.08] text-white/55 hover:text-white/80'
            }`}
            title="Fully custom 24-hour schedule, editable below"
          >
            <PenLine className="w-3 h-3" />
            Custom
          </button>
        </div>
        {!isCustom && (
          <p className="text-[10px] text-white/45 mt-1">
            {source === 'real'
              ? 'Curve from real 2011–2014 meter readings, scaled to this type\u2019s peak. Switch to Custom to edit it.'
              : 'Built-in mathematical model. Switch to Custom to edit it.'}
          </p>
        )}
      </div>

      {/* Presets (custom mode only) */}
      {isCustom && (
        <div className="flex flex-wrap gap-2">
          <span className="text-xs text-white/45 self-center mr-1 flex items-center gap-1">
            <Sparkles className="w-3 h-3" /> Presets:
          </span>
          {Object.entries(DEMAND_PRESETS).map(([key, preset]) => (
            <button
              key={key}
              onClick={() => applyPreset(key as DemandPresetName)}
              className="px-2.5 py-1 text-xs rounded-lg bg-white/[0.04] border border-white/[0.08] text-white/55 hover:text-violet-200 hover:border-violet-500/30 transition-all"
              title={preset.description}
            >
              {preset.label}
            </button>
          ))}
          <button
            onClick={resetSchedule}
            className="px-2.5 py-1 text-xs rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 hover:bg-amber-500/20 transition-all flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>
      )}

      {/* Interactive SVG drag editor */}
      <div className="relative">
        <div
          className={`relative rounded-lg overflow-hidden border border-white/[0.08] bg-black/40 select-none ${
            isCustom ? 'cursor-crosshair touch-none' : 'opacity-75'
          }`}
          style={{ height: '160px' }}
          onPointerDown={isCustom ? handleSvgInteraction : undefined}
          onPointerMove={isCustom ? (e) => { if (e.buttons === 1) handleSvgInteraction(e); } : undefined}
        >
          <svg ref={svgRef} className="w-full h-full" preserveAspectRatio="none">
            {/* Grid lines */}
            {[0.25, 0.5, 0.75].map((frac) => (
              <line key={frac} x1="0" y1={`${frac * 100}%`} x2="100%" y2={`${frac * 100}%`} stroke="#111827" strokeWidth="0.5" />
            ))}
            {/* Hour markers */}
            {Array.from({ length: 24 }).map((_, h) => (
              <line key={h} x1={`${(h / 23) * 100}%`} y1="0" x2={`${(h / 23) * 100}%`} y2="100%" stroke={h % 6 === 0 ? '#111827' : '#131a2c'} strokeWidth="0.5" />
            ))}
            {/* Area fill */}
            <path
              d={`M 0 100% ${activeSchedule.map((kW, h) => {
                const x = (h / 23) * 100;
                const y = 100 - (kW / maxChartVal) * 100;
                return `L ${x}% ${y}%`;
              }).join(' ')} L 100% 100% Z`}
              fill={dayMode === 'weekday' ? 'rgba(196,181,253,0.1)' : 'rgba(240,171,252,0.1)'}
            />
            {/* Line */}
            <polyline
              points={activeSchedule.map((kW, h) => {
                const x = (h / 23) * 100;
                const y = 100 - (kW / maxChartVal) * 100;
                return `${x}%,${y}%`;
              }).join(' ')}
              fill="none"
              stroke={dayMode === 'weekday' ? '#c4b5fd' : '#f0abfc'}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
            {/* Points */}
            {activeSchedule.map((kW, h) => {
              const x = (h / 23) * 100;
              const y = 100 - (kW / maxChartVal) * 100;
              return (
                <circle
                  key={h}
                  cx={`${x}%`}
                  cy={`${y}%`}
                  r="3"
                  fill={dayMode === 'weekday' ? '#c4b5fd' : '#f0abfc'}
                  className="hover:r-5 transition-all"
                />
              );
            })}
          </svg>
          {/* Hour labels overlay */}
          <div className="absolute bottom-1 left-0 right-0 flex justify-between px-2 text-[9px] text-white/30 pointer-events-none">
            <span>00</span><span>06</span><span>12</span><span>18</span><span>23</span>
          </div>
          {/* Drag hint */}
          <div className="absolute top-2 right-3 text-[10px] text-white/30 pointer-events-none">
            {isCustom ? 'Drag to adjust' : 'Read-only — switch to Custom to edit'}
          </div>
        </div>
      </div>

      {/* Full chart with axis labels */}
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
          <XAxis dataKey="label" tick={{ fontSize: 9, fill: 'rgba(255,255,255,0.45)' }} interval={2} />
          <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} label={{ value: 'kW', angle: -90, position: 'insideLeft', style: { fill: 'rgba(255,255,255,0.45)', fontSize: 10 } }} />
          <Tooltip
            contentStyle={{ background: '#080c16', border: '1px solid rgba(196,181,253,0.2)', borderRadius: '8px', fontSize: '12px' }}
            labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
          />
          <ReferenceLine x={`${String(peakHour).padStart(2, '0')}:00`} stroke="#fbbf24" strokeDasharray="4 4" label={{ value: 'Peak', fill: '#fbbf24', fontSize: 10, position: 'top' }} />
          <Line
            type="monotone"
            dataKey="kW"
            stroke={dayMode === 'weekday' ? '#c4b5fd' : '#f0abfc'}
            strokeWidth={2}
            dot={{ r: 3, fill: dayMode === 'weekday' ? '#c4b5fd' : '#f0abfc' }}
          />
        </LineChart>
      </ResponsiveContainer>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white/[0.04] rounded-lg p-2.5 border border-white/[0.08]">
          <div className="text-[10px] text-white/45 uppercase tracking-wider">Daily Total</div>
          <div className="text-lg font-bold text-violet-200">{totalDailyKwh.toFixed(1)} <span className="text-xs text-white/45">kWh</span></div>
        </div>
        <div className="bg-white/[0.04] rounded-lg p-2.5 border border-white/[0.08]">
          <div className="text-[10px] text-white/45 uppercase tracking-wider">Peak Demand</div>
          <div className="text-lg font-bold text-amber-300">{peakDemand.toFixed(1)} <span className="text-xs text-white/45">kW</span></div>
        </div>
        <div className="bg-white/[0.04] rounded-lg p-2.5 border border-white/[0.08]">
          <div className="text-[10px] text-white/45 uppercase tracking-wider">Peak Hour</div>
          <div className="text-lg font-bold text-pink-200">{String(peakHour).padStart(2, '0')}:00</div>
        </div>
      </div>

      {/* Intensity multiplier */}
      <div>
        <div className="flex justify-between items-center mb-1.5">
          <label className="text-xs text-white/55">Demand Intensity Multiplier</label>
          <span className="text-xs text-violet-200 font-mono">{demand.intensityMultiplier.toFixed(2)}×</span>
        </div>
        <input
          type="range"
          min={0.1} max={3} step={0.05}
          value={demand.intensityMultiplier}
          onChange={(e) => onChange({ demand: { ...demand, intensityMultiplier: parseFloat(e.target.value) } })}
          className="w-full h-1.5 bg-white/[0.05] rounded-full appearance-none cursor-pointer accent-violet-400"
        />
        <p className="text-[10px] text-white/45 mt-1">Scales the entire demand curve up or down. 1.0 = original, 2.0 = double the demand.</p>
      </div>

      {/* Weekend profile toggle */}
      <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
        <div>
          <span className="text-xs text-white/80">Separate weekend profile</span>
          <p className="text-[10px] text-white/45 mt-0.5">When enabled, this building uses a different demand curve on simulated weekends.</p>
        </div>
        <button
          onClick={() => toggleWeekendProfile(!demand.hasWeekendProfile)}
          className={`relative w-11 h-6 rounded-full transition-all ${
            demand.hasWeekendProfile ? 'bg-pink-500/40' : 'bg-white/[0.08]'
          }`}
        >
          <span
            className={`absolute top-0.5 w-5 h-5 rounded-full bg-white/90 transition-all ${
              demand.hasWeekendProfile ? 'left-5' : 'left-0.5'
            }`}
          />
        </button>
      </div>
    </div>
  );
}
