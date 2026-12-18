import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Activity, ShieldCheck, TrendingDown, Zap, Battery, Grid3x3, Sun, Eraser } from 'lucide-react';
import type { SimulationEngine } from '@/simulation/engine';
import type { SimulationStep, AnomalyAlert } from '@/types';
import { detectAnomalies } from '@/simulation/anomaly';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine,
} from 'recharts';

const MAX_LOG_SIZE = 200;

export function AnomalyDetection({ engine, currentStep }: { engine: SimulationEngine; currentStep: SimulationStep | null }) {
  const [selectedBuilding, setSelectedBuilding] = useState<string>('all');

  // Persistent alert log: accumulates every anomaly detected during the run
  // (seeded from recent history on mount), instead of being recomputed per render.
  const logRef = useRef<AnomalyAlert[]>([]);
  const [, forceLogUpdate] = useState(0);
  const lastProcessedStepRef = useRef<number>(-1);
  const seededRef = useRef(false);

  const appendUnique = (alerts: AnomalyAlert[]) => {
    if (alerts.length === 0) return;
    const seen = new Set(logRef.current.map((a) => `${a.buildingId}-${a.type}-${a.timestamp}`));
    let added = false;
    for (const a of alerts) {
      const key = `${a.buildingId}-${a.type}-${a.timestamp}`;
      if (!seen.has(key)) {
        seen.add(key);
        logRef.current.push(a);
        added = true;
      }
    }
    if (logRef.current.length > MAX_LOG_SIZE) {
      logRef.current = logRef.current.slice(-MAX_LOG_SIZE);
    }
    if (added) forceLogUpdate((n) => n + 1);
  };

  // Seed the log from the last 24h of history when the page first opens
  useEffect(() => {
    if (seededRef.current || engine.history.length < 5) return;
    seededRef.current = true;
    const window = engine.history.slice(-96);
    for (let i = 3; i < window.length; i++) {
      appendUnique(detectAnomalies(window[i], window.slice(0, i + 1)));
    }
    if (engine.history.length > 0) {
      lastProcessedStepRef.current = engine.history[engine.history.length - 1].timestep;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Append live anomalies as each new step completes
  useEffect(() => {
    if (!currentStep) return;
    if (currentStep.timestep === lastProcessedStepRef.current) return;
    lastProcessedStepRef.current = currentStep.timestep;
    appendUnique(detectAnomalies(currentStep, engine.history));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep?.timestep]);

  const activeAnomalies = useMemo(() => {
    return detectAnomalies(currentStep, engine.history);
  }, [currentStep, engine.history]);

  const allAnomalies = useMemo(() => {
    return [...logRef.current].reverse();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logRef.current.length, currentStep?.timestep]);

  const clearLog = () => {
    logRef.current = [];
    forceLogUpdate((n) => n + 1);
  };

  // Demand vs expected chart
  const demandData = useMemo(() => {
    if (engine.history.length === 0) return [];
    const window = engine.history.slice(-48);
    const avgDemand = window.reduce((sum, step) => sum + step.totalDemand, 0) / Math.max(1, window.length);
    return window.map((s) => ({
      time: s.timestamp,
      demand: parseFloat(s.totalDemand.toFixed(1)),
      expected: parseFloat(avgDemand.toFixed(1)),
      anomaly: s.totalDemand > avgDemand * 1.8 ? s.totalDemand : null,
    }));
  }, [engine.history]);

  const filteredAnomalies = selectedBuilding === 'all'
    ? allAnomalies
    : allAnomalies.filter((a) => a.buildingId === selectedBuilding);

  const severityColors: Record<string, string> = {
    high: 'bg-red-500/10 border-red-500/30 text-red-300',
    medium: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
    low: 'bg-violet-500/10 border-violet-500/30 text-violet-200',
  };

  const typeIcons: Record<string, typeof AlertTriangle> = {
    demand_spike: Zap,
    solar_drop: Sun,
    battery_drain: Battery,
    grid_overload: Grid3x3,
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="glass-card p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400" />
          <div>
            <span className="text-sm font-medium text-white/90">Energy Anomaly Detection</span>
            <span className="text-[10px] text-white/45 bg-white/[0.04] px-2 py-0.5 rounded-full border border-white/[0.08] ml-2">
              Rule-Based Heuristics · Simulated
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-white/45">Building:</span>
          <select
            value={selectedBuilding}
            onChange={(e) => setSelectedBuilding(e.target.value)}
            className="bg-white/[0.06] border border-white/[0.1] rounded-lg px-3 py-1.5 text-sm text-white/90 focus:outline-none focus:border-violet-400/50"
          >
            <option value="all">All Buildings</option>
            {engine.config.buildings.map((b) => (
              <option key={b.id} value={b.id}>{b.id} — {b.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Status cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <ShieldCheck className="w-4 h-4 text-violet-300" />
            <span className="text-xs text-white/45">System Status</span>
          </div>
          <div className={`text-lg font-bold ${activeAnomalies.length === 0 ? 'text-violet-400' : 'text-amber-400'}`}>
            {activeAnomalies.length === 0 ? 'NORMAL' : `${activeAnomalies.length} ACTIVE`}
          </div>
        </div>
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="w-4 h-4 text-red-400" />
            <span className="text-xs text-white/45">High Severity (logged)</span>
          </div>
          <div className="text-lg font-bold text-red-400">
            {allAnomalies.filter((a) => a.severity === 'high').length}
          </div>
        </div>
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <Activity className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-white/45">Total Logged</span>
          </div>
          <div className="text-lg font-bold text-amber-400">{allAnomalies.length}</div>
        </div>
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <TrendingDown className="w-4 h-4 text-violet-300" />
            <span className="text-xs text-white/45">Detection Coverage</span>
          </div>
          <div className="text-lg font-bold text-violet-300">4 Types</div>
        </div>
      </div>

      {/* Current anomalies */}
      {activeAnomalies.length > 0 && (
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-3">Active Anomalies (Current Step)</h3>
          <div className="space-y-2">
            {activeAnomalies.map((a) => {
              const Icon = typeIcons[a.type] || AlertTriangle;
              return (
                <div
                  key={a.id}
                  className={`flex items-center gap-3 rounded-lg px-4 py-3 border ${severityColors[a.severity]}`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <div className="flex-1">
                    <div className="text-sm font-medium">{a.message}</div>
                    <div className="text-xs text-white/45 mt-0.5">
                      {a.buildingId} · {a.timestamp} · Expected: {a.expectedValue.toFixed(1)} · Actual: {a.actualValue.toFixed(1)}
                    </div>
                  </div>
                  <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08]">
                    {a.severity}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Persistent anomaly log */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium text-white/80">Persistent Alert Log</h3>
          {allAnomalies.length > 0 && (
            <button
              onClick={clearLog}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.1] text-white/55 text-xs hover:text-white/90 hover:bg-white/[0.08] transition-all"
            >
              <Eraser className="w-3.5 h-3.5" />
              Clear Log
            </button>
          )}
        </div>
        <p className="text-xs text-white/45 mb-3">
          Every anomaly detected during this run is recorded here (newest first, up to {MAX_LOG_SIZE} entries) — not just the current step.
        </p>
        {filteredAnomalies.length === 0 ? (
          <div className="text-sm text-white/45 text-center py-6">
            <ShieldCheck className="w-8 h-8 mx-auto mb-2 text-violet-400/50" />
            No anomalies logged yet. System operating normally.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-80 overflow-y-auto scrollbar-thin">
            {filteredAnomalies.map((a, i) => {
              const Icon = typeIcons[a.type] || AlertTriangle;
              return (
                <div
                  key={`${a.id}-${i}`}
                  className="flex items-center gap-3 text-xs bg-white/[0.03] rounded-lg px-3 py-2"
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${
                    a.severity === 'high' ? 'text-red-400' : a.severity === 'medium' ? 'text-amber-400' : 'text-violet-300'
                  }`} />
                  <span className="text-white/45 font-mono">{a.timestamp}</span>
                  <span className="text-white/55">{a.buildingId}</span>
                  <span className="text-white/80 flex-1 truncate">{a.message}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                    a.severity === 'high' ? 'bg-red-500/15 text-red-300' : a.severity === 'medium' ? 'bg-amber-500/15 text-amber-300' : 'bg-violet-500/15 text-violet-200'
                  }`}>
                    {a.severity}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Demand anomaly chart */}
      {demandData.length > 0 && (
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">Demand Monitoring — Actual vs Expected</h3>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={demandData}>
              <defs>
                <linearGradient id="demandAnomGrad" x1="0" y1="0" y2="1" x2="0">
                  <stop offset="0%" stopColor="#c4b5fd" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#c4b5fd" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
              <Tooltip
                contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }}
                labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
              />
              <ReferenceLine y={demandData[0]?.expected} stroke="#f87171" strokeDasharray="5 5" label={{ value: 'Expected', fill: '#f87171', fontSize: 10 }} />
              <Area type="monotone" dataKey="demand" stroke="#c4b5fd" strokeWidth={2} fill="url(#demandAnomGrad)" name="Demand (kW)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
