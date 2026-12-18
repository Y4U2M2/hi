import { useMemo } from 'react';
import { CloudRain, Sun, Cloud, Cloudy, Droplets, Zap, Thermometer, TrendingDown, AlertTriangle, MapPin, Satellite, FlaskConical } from 'lucide-react';
import type { SimulationEngine } from '@/simulation/engine';
import type { WeatherState, WeatherCondition } from '@/types';
import { cloudCoverAt, solarMultiplierFromCloud } from '@/simulation/weather';
import { buildRealTimeline, type RealWeatherData } from '@/simulation/realWeather';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
  LineChart, Line,
} from 'recharts';

const WEATHER_ICONS: Record<WeatherCondition, typeof Sun> = {
  clear: Sun,
  partly_cloudy: Cloud,
  cloudy: Cloudy,
  rain: Droplets,
  storm: CloudRain,
};

const WEATHER_COLORS: Record<WeatherCondition, string> = {
  clear: 'text-amber-400',
  partly_cloudy: 'text-violet-200',
  cloudy: 'text-white/55',
  rain: 'text-blue-400',
  storm: 'text-pink-300',
};

interface WeatherImpactProps {
  engine: SimulationEngine;
  weather: WeatherState;
  weatherIsReal: boolean;
  weatherLocationName: string;
  realWeather: RealWeatherData | null;
  cloudOverride: number | null;
  onCloudOverrideChange: (value: number | null) => void;
}

export function WeatherImpact({
  engine,
  weather,
  weatherIsReal,
  weatherLocationName,
  realWeather,
  cloudOverride,
  onCloudOverrideChange,
}: WeatherImpactProps) {
  const sliderCloudCover = cloudOverride ?? weather.cloudCover;

  // Simulated fallback weather for a given absolute hour (the same seeded model
  // the engine uses when real data is unavailable).
  const simulatedFallback = useMemo(() => {
    return (absHour: number) => {
      const hour = ((absHour % 24) + 24) % 24;
      const dayIndex = Math.floor(absHour / 24);
      const cloud = cloudCoverAt(hour, 42 + dayIndex * 7, engine.config.solarVariability);
      return {
        condition: 'cloudy' as WeatherCondition,
        cloudCover: cloud,
        temperature: 22 - cloud * 8,
        solarImpact: solarMultiplierFromCloud(cloud),
        label: 'Simulated',
      };
    };
  }, [engine.config.solarVariability]);

  // 24h timeline: real Open-Meteo data when available, simulated otherwise.
  // With a cloud slider override active, solar follows the slider while
  // temperatures stay on the real/simulated forecast (cloud ≠ temperature).
  const timeline = useMemo(() => {
    const fromAbs = engine.currentAbsHour();
    if (realWeather) {
      return buildRealTimeline(realWeather, fromAbs, 24, simulatedFallback).map((entry) => {
        if (cloudOverride === null) return entry;
        const s = entry.state;
        return {
          ...entry,
          state: { ...s, cloudCover: cloudOverride, solarImpact: solarMultiplierFromCloud(cloudOverride) },
        };
      });
    }
    return Array.from({ length: 24 }, (_, i) => ({
      state: simulatedFallback(fromAbs + i),
      real: false,
    }));
  }, [realWeather, engine.currentHour, engine.dayCount, cloudOverride, simulatedFallback, weather]);

  const chartData = useMemo(() => {
    return timeline.map((entry, i) => ({
      hour: `+${i}h`,
      cloudCover: parseFloat((entry.state.cloudCover * 100).toFixed(1)),
      solarImpact: parseFloat((entry.state.solarImpact * 100).toFixed(1)),
      temperature: entry.state.temperature,
      real: entry.real,
    }));
  }, [timeline]);

  const currentIcon = WEATHER_ICONS[weather.condition] || Sun;
  const CurrentIcon = currentIcon;

  // Impact analysis driven by the engine's actual irradiance model: cluster
  // capacity x solar curve at the current hour, before and after weather losses.
  const solarImpactAnalysis = useMemo(() => {
    const hour = engine.currentHour;
    const irradiance = engine.config.buildings.reduce((sum, b) => {
      const shift = b.solar?.orientationShift ?? 0;
      const degradation = b.solar?.degradationFactor ?? 1;
      return sum + b.solarCapacity * irradianceAt(hour, shift, degradation);
    }, 0);
    const clearSkySolar = irradiance; // cluster-wide clear-sky kW at this sim hour
    const actualSolar = clearSkySolar * weather.solarImpact;
    const lostSolar = clearSkySolar - actualSolar;
    return {
      clearSkySolar: parseFloat(clearSkySolar.toFixed(1)),
      actualSolar: parseFloat(actualSolar.toFixed(1)),
      lostSolar: parseFloat(lostSolar.toFixed(1)),
      lossPercent: ((1 - weather.solarImpact) * 100),
    };
  }, [weather, engine.currentHour, engine.config]);

  // Scenario preview under the slider (solar only — temperature untouched).
  const scenarioSolarImpact = solarMultiplierFromCloud(sliderCloudCover);

  const SimIcon = WEATHER_ICONS[weather.condition] || Sun;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Current weather */}
      <div className="glass-card p-6 bg-gradient-to-br from-white/[0.04] to-black/40">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className={`w-16 h-16 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center ${WEATHER_COLORS[weather.condition]}`}>
              <CurrentIcon className="w-8 h-8" />
            </div>
            <div>
              <div className="text-2xl font-semibold text-white">{weather.label}</div>
              <div className="flex items-center gap-4 mt-2 text-sm flex-wrap">
                <span className="flex items-center gap-1.5 text-white/55">
                  <Thermometer className="w-4 h-4 text-red-400" />
                  {weather.temperature}°C
                </span>
                <span className="flex items-center gap-1.5 text-white/55">
                  <Cloud className="w-4 h-4 text-white/45" />
                  {(weather.cloudCover * 100).toFixed(0)}% cloud
                </span>
                <span className="flex items-center gap-1.5 text-white/55">
                  <Zap className="w-4 h-4 text-amber-400" />
                  Solar impact: {(weather.solarImpact * 100).toFixed(0)}%
                </span>
              </div>
            </div>
          </div>
          <div className="text-right space-y-2">
            <div>
              <div className="text-[10px] text-white/45 uppercase tracking-wider">Sim Time</div>
              <div className="text-sm font-mono text-white/80">Day {engine.dayCount} · {engine.history[engine.history.length - 1]?.timestamp || '00:00'}</div>
            </div>
            <div className="flex items-center justify-end gap-1.5 text-xs">
              <MapPin className="w-3.5 h-3.5 text-white/45" />
              <span className="text-white/70">{weatherLocationName}</span>
            </div>
            {cloudOverride !== null ? (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/15 border border-violet-400/30 px-2.5 py-1 text-[11px] text-violet-200">
                <FlaskConical className="w-3.5 h-3.5" /> Manual override
              </div>
            ) : weatherIsReal ? (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/25 px-2.5 py-1 text-[11px] text-emerald-300">
                <Satellite className="w-3.5 h-3.5" /> Real data · Open-Meteo
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-400/25 px-2.5 py-1 text-[11px] text-amber-300">
                <FlaskConical className="w-3.5 h-3.5" /> Simulated fallback
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Solar impact analysis */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-card p-4">
          <Sun className="w-5 h-5 text-amber-400 mb-2" />
          <div className="text-2xl font-bold text-amber-400">{solarImpactAnalysis.clearSkySolar} kW</div>
          <div className="text-xs text-white/45 mt-1">Clear-sky solar at this hour (cluster)</div>
        </div>
        <div className="glass-card p-4">
          <Zap className="w-5 h-5 text-violet-300 mb-2" />
          <div className="text-2xl font-bold text-violet-300">{solarImpactAnalysis.actualSolar} kW</div>
          <div className="text-xs text-white/45 mt-1">Expected solar (current weather)</div>
        </div>
        <div className="glass-card p-4">
          <TrendingDown className="w-5 h-5 text-red-400 mb-2" />
          <div className="text-2xl font-bold text-red-400">{solarImpactAnalysis.lossPercent.toFixed(1)}%</div>
          <div className="text-xs text-white/45 mt-1">Solar reduction ({solarImpactAnalysis.lostSolar} kW lost)</div>
        </div>
      </div>

      {/* 24h Weather Timeline */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-medium text-white/80">24-Hour Weather Timeline</h3>
          <span className="text-[11px] text-white/45">{weatherIsReal ? 'Real forecast · Open-Meteo' : 'Simulated model'}</span>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin">
          {timeline.map((entry, i) => {
            const Icon = WEATHER_ICONS[entry.state.condition] || Sun;
            return (
              <div
                key={i}
                className={`shrink-0 w-20 rounded-xl p-2.5 border text-center ${
                  entry.real ? 'bg-white/[0.04] border-white/[0.08]' : 'bg-amber-500/[0.04] border-amber-500/15 border-dashed'
                }`}
              >
                <div className="text-[10px] text-white/45 mb-1">+{i}h</div>
                <Icon className={`w-6 h-6 mx-auto mb-1 ${WEATHER_COLORS[entry.state.condition]}`} />
                <div className="text-[10px] text-white/55">{(entry.state.cloudCover * 100).toFixed(0)}%</div>
                <div className="text-[10px] text-white/45">{entry.state.temperature}°</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Weather impact charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">Cloud Cover & Solar Impact (24h)</h3>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="cloudGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(255,255,255,0.55)" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="rgba(255,255,255,0.55)" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="solarImpactGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#fbbf24" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
              <XAxis dataKey="hour" tick={{ fontSize: 9, fill: 'rgba(255,255,255,0.45)' }} />
              <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
              <Tooltip
                contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }}
                labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Area type="monotone" dataKey="cloudCover" stroke="rgba(255,255,255,0.55)" strokeWidth={2} fill="url(#cloudGrad)" name="Cloud Cover (%)" />
              <Area type="monotone" dataKey="solarImpact" stroke="#fbbf24" strokeWidth={2} fill="url(#solarImpactGrad)" name="Solar Impact (%)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-white/80">Temperature (24h)</h3>
            <span className="text-[11px] text-white/45">{weatherIsReal ? 'Measured / forecast' : 'Simulated model'}</span>
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
              <XAxis dataKey="hour" tick={{ fontSize: 9, fill: 'rgba(255,255,255,0.45)' }} />
              <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} unit="°C" />
              <Tooltip
                contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }}
                labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
              />
              <Line type="monotone" dataKey="temperature" stroke="#f87171" strokeWidth={2} dot={false} name="Temperature (°C)" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Interactive weather simulator */}
      <div className="glass-card p-5">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h3 className="text-sm font-medium text-white/80">Interactive Weather Simulator</h3>
            <p className="text-xs text-white/45 mt-1">
              Drag to test what different cloud cover would do to solar generation. Temperatures keep
              following the {weatherIsReal ? 'real forecast' : 'simulated model'} — clouds do not change temperature instantly.
            </p>
          </div>
          {cloudOverride !== null && (
            <button
              type="button"
              onClick={() => onCloudOverrideChange(null)}
              className="shrink-0 text-xs px-3 py-1.5 rounded-lg border border-violet-300/30 text-violet-200 hover:bg-violet-300/10 transition-colors"
            >
              Reset to real weather
            </button>
          )}
        </div>
        <div className="flex items-center gap-6">
          <div className={`w-20 h-20 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center ${WEATHER_COLORS[weather.condition]}`}>
            <SimIcon className="w-10 h-10" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-white/80">Scenario: {sliderCloudCover === 0 ? 'clear skies' : 'cloud cover applied'}</span>
              <span className="text-sm text-violet-200 font-mono">Solar: {(scenarioSolarImpact * 100).toFixed(0)}%</span>
            </div>
            <input
              type="range"
              min="0" max="1" step="0.05"
              value={sliderCloudCover}
              onChange={(e) => onCloudOverrideChange(parseFloat(e.target.value))}
              className="w-full h-2 bg-white/[0.05] rounded-full appearance-none cursor-pointer accent-violet-400"
            />
            <div className="flex justify-between text-[10px] text-white/45 mt-1">
              <span>Clear (0%)</span>
              <span>{(sliderCloudCover * 100).toFixed(0)}% cloud cover</span>
              <span>Storm (100%)</span>
            </div>
          </div>
        </div>
        <div className="mt-4 p-3 bg-white/[0.03] rounded-lg border border-white/[0.08]">
          <div className="text-xs text-white/55">
            {cloudOverride !== null && <span className="text-violet-200">Scenario active in the live simulation. </span>}
            <span className="text-white/45">Impact on cluster: </span>
            At {(sliderCloudCover * 100).toFixed(0)}% cloud cover, solar generation would be reduced by{' '}
            <span className="text-red-400">{((1 - scenarioSolarImpact) * 100).toFixed(1)}%</span>.
            The MARL system would compensate by increasing battery discharge and grid imports,
            prioritizing energy sharing between buildings with remaining solar capacity.
          </div>
        </div>
      </div>

      {/* MARL adaptation note */}
      {weather.cloudCover > 0.4 && (
        <div className="glass-card p-4 bg-amber-500/5 border-amber-500/20 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 mt-0.5 shrink-0" />
          <div>
            <div className="text-sm font-medium text-amber-300 mb-1">Weather Adaptation Active</div>
            <p className="text-xs text-white/55">
              Current cloud cover ({(weather.cloudCover * 100).toFixed(0)}%) is reducing solar generation.
              MARL agents are adjusting strategy: increased battery discharge during low-solar periods,
              prioritized energy sharing from buildings with better solar exposure, and strategic grid imports
              during off-peak pricing to preserve battery capacity.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/** Cluster-average clear-sky irradiance (0..1) at a sim hour, mirroring the engine. */
function irradianceAt(hour: number, orientationShift: number, degradation: number): number {
  // Engine formula: solarIrradianceForBuilding(hour, shift, degradation)
  if (orientationShift === 0 && degradation === 1) return irradianceFactor(hour);
  return irradianceFactor(hour - orientationShift) * degradation;
}

function irradianceFactor(hour: number): number {
  if (hour < 6 || hour > 18.5) return 0;
  const x = (hour - 12.5) / 6.5;
  const factor = Math.exp(-2.5 * x * x);
  return Math.max(0, Math.min(1, factor));
}
