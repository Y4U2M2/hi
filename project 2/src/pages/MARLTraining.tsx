import { Zap, TrendingUp, TrendingDown, Activity, Clock, DollarSign, Battery, Sun, ArrowRight, Brain, Upload, CheckCircle2, History, RotateCcw } from 'lucide-react';
import { useMemo, useState, useEffect, useRef } from 'react';
import type { SimulationEngine } from '@/simulation/engine';
import type { MPCPlan } from '@/agents/mpc';
import type { LoadedMarlModel, MarlModelFile } from '@/agents/marlModel';
import { parseMarlModel } from '@/agents/marlModel';
import type { MarlModelRow } from '@/lib/persistence';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  Legend, AreaChart, Area, BarChart, Bar, Cell,
} from 'recharts';
import { BarChartDefs, BarChartGrid, BarChartTooltip, barActiveProps, barAxisTick, barFill } from '@/components/BarChartKit';

export function MARLTraining({
  engine,
  marlModel,
  modelVersions,
  uploadMarlModel,
  activateMarlModel,
}: {
  engine: SimulationEngine;
  marlModel: LoadedMarlModel | null;
  modelVersions: MarlModelRow[];
  uploadMarlModel: (label: string, weights: unknown, buildingTypes: string[], evalSummary: Record<string, unknown>, trainedSteps: number | null, baseRules: string | null) => Promise<boolean>;
  activateMarlModel: (id: string) => Promise<boolean>;
}) {
  const [horizonHours, setHorizonHours] = useState(12);
  const [plan, setPlan] = useState<MPCPlan | null>(null);
  const [optimizing, setOptimizing] = useState(false);
  const [, forceUpdate] = useState(0);

  // Auto-update plan from engine when in MPC mode
  useEffect(() => {
    const interval = setInterval(() => {
      const cached = engine.mpcPlan;
      if (cached) setPlan(cached);
      forceUpdate((n) => n + 1);
    }, 500);
    return () => clearInterval(interval);
  }, [engine]);

  const generatePlan = () => {
    setOptimizing(true);
    setTimeout(() => {
      const p = engine.planMPC(horizonHours);
      setPlan(p);
      setOptimizing(false);
    }, 50);
  };

  // Build chart data from plan: cluster-level projected grid import and battery SOC
  const planChartData = useMemo(() => {
    if (!plan) return [];
    const dtHours = engine.config.timeStepMinutes / 60;
    const horizonSteps = Math.ceil(plan.horizonHours / dtHours);
    const data: Record<number, { hour: number; gridImport: number; gridExport: number; batterySoc: number; solar: number; demand: number; price: number }> = {};

    for (const step of plan.steps) {
      if (!data[step.hour]) {
        data[step.hour] = { hour: step.hour, gridImport: 0, gridExport: 0, batterySoc: 0, solar: 0, demand: 0, price: step.gridPrice };
      }
      data[step.hour].gridImport += step.plannedGridImport;
      data[step.hour].gridExport += step.plannedGridExport;
      data[step.hour].batterySoc += step.plannedBatterySoc;
      data[step.hour].solar += step.solarForecast;
      data[step.hour].demand += step.demandForecast;
    }

    const buildingCount = engine.config.buildings.length;
    return Object.values(data).map((d) => ({
      hour: `${Math.floor(d.hour).toString().padStart(2, '0')}:00`,
      gridImport: parseFloat(d.gridImport.toFixed(2)),
      gridExport: parseFloat(d.gridExport.toFixed(2)),
      batterySoc: parseFloat((d.batterySoc / buildingCount * 100).toFixed(1)),
      solar: parseFloat(d.solar.toFixed(2)),
      demand: parseFloat(d.demand.toFixed(2)),
      price: parseFloat(d.price.toFixed(3)),
    }));
  }, [plan, engine]);

  // Per-building planned actions for the first few timesteps
  const buildingPlans = useMemo(() => {
    if (!plan) return [];
    const dtHours = engine.config.timeStepMinutes / 60;
    const firstHour = plan.createdAtHour;
    const firstSteps = plan.steps.filter((s) => Math.abs(s.hour - firstHour) < dtHours * 0.5);
    return firstSteps;
  }, [plan]);

  // Price tiers over horizon for display
  const priceForecast = useMemo(() => {
    if (!plan) return [];
    const seen = new Set<number>();
    return plan.steps.filter((s) => {
      if (seen.has(s.hour)) return false;
      seen.add(s.hour);
      return true;
    }).map((s) => ({
      hour: `${Math.floor(s.hour).toString().padStart(2, '0')}:00`,
      price: s.gridPrice,
      tier: s.priceTier,
    }));
  }, [plan]);

  return (
    <div className="space-y-6 animate-fade-in">
      <TrainedModelManager
        marlModel={marlModel}
        modelVersions={modelVersions}
        uploadMarlModel={uploadMarlModel}
        activateMarlModel={activateMarlModel}
      />

      {/* Info banner */}
      <div className="glass-card p-4 bg-violet-500/5 border-violet-500/20 flex items-start gap-3">
        <Zap className="w-5 h-5 text-violet-400 mt-0.5 shrink-0" />
        <div>
          <h3 className="text-sm font-medium text-violet-300 mb-1">Model Predictive Control — No Training Required</h3>
          <p className="text-xs text-white/55">
            MPC computes the mathematically optimal action at every timestep by solving a constrained optimization
            over a 12-hour forecast horizon. It replans every 15 minutes with updated forecasts. No neural network
            training, no GPU, no approximation — just guaranteed optimal decisions from the available forecast data.
          </p>
        </div>
      </div>

      {/* Controls + stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <Clock className="w-4 h-4 text-violet-300" />
            <span className="text-xs text-white/45">Horizon</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={4}
              max={24}
              step={2}
              value={horizonHours}
              onChange={(e) => setHorizonHours(Number(e.target.value))}
              className="flex-1 accent-violet-400"
            />
            <span className="text-sm font-bold text-violet-200">{horizonHours}h</span>
          </div>
        </div>
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <DollarSign className="w-4 h-4 text-violet-400" />
            <span className="text-xs text-white/45">Projected Cost</span>
          </div>
          <div className="text-2xl font-bold text-violet-300">
            ${plan ? plan.totalProjectedCost.toFixed(2) : '—'}
          </div>
        </div>
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <TrendingDown className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-white/45">Projected Grid Import</span>
          </div>
          <div className="text-2xl font-bold text-amber-300">
            {plan ? `${plan.totalProjectedGridImport.toFixed(1)} kWh` : '—'}
          </div>
        </div>
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-2">
            <Activity className="w-4 h-4 text-red-400" />
            <span className="text-xs text-white/45">Peak Grid Demand</span>
          </div>
          <div className="text-2xl font-bold text-red-300">
            {plan ? `${plan.peakGridDemand.toFixed(1)} kW` : '—'}
          </div>
        </div>
      </div>

      {/* Generate plan button */}
      <div className="flex items-center gap-3">
        <button
          onClick={generatePlan}
          disabled={optimizing}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-500/15 to-violet-500/15 border border-violet-400/25 text-violet-200 text-sm font-medium hover:from-violet-500/25 hover:to-violet-500/25 transition-all disabled:opacity-50"
        >
          {optimizing ? (
            <>
              <div className="w-4 h-4 border-2 border-violet-300 border-t-transparent rounded-full animate-spin" />
              Optimizing...
            </>
          ) : (
            <>
              <Zap className="w-4 h-4" />
              Solve MPC Optimization
            </>
          )}
        </button>
        {plan && (
          <span className="text-xs text-white/45">
            Plan computed for hour {Math.floor(plan.createdAtHour).toString().padStart(2, '0')}:00 — {plan.steps.length} decision points across {plan.horizonHours}h
          </span>
        )}
      </div>

      {plan && planChartData.length > 0 && (
        <>
          {/* Planned grid import vs solar vs demand */}
          <div className="glass-card p-5">
            <h3 className="text-sm font-medium text-white/80 mb-1">Planned Horizon — Energy Balance</h3>
            <p className="text-xs text-white/45 mb-4">Forecasted solar, demand, and planned grid imports over the optimization horizon</p>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={planChartData}>
                <defs>
                  <linearGradient id="solarPlanGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fbbf24" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#fbbf24" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="demandPlanGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f87171" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#f87171" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gridPlanGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#a78bfa" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#a78bfa" stopOpacity={0} />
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
                <Area type="monotone" dataKey="solar" stroke="#fbbf24" strokeWidth={2} fill="url(#solarPlanGrad)" name="Solar Forecast (kW)" />
                <Area type="monotone" dataKey="demand" stroke="#f87171" strokeWidth={2} fill="url(#demandPlanGrad)" name="Demand Forecast (kW)" />
                <Area type="monotone" dataKey="gridImport" stroke="#a78bfa" strokeWidth={2} fill="url(#gridPlanGrad)" name="Planned Grid Import (kW)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Battery SOC plan + Price forecast */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="glass-card p-5">
              <h3 className="text-sm font-medium text-white/80 mb-1">Planned Battery SOC Trajectory</h3>
              <p className="text-xs text-white/45 mb-4">Average battery state of charge over the horizon — MPC pre-charges before peak hours</p>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={planChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
                  <XAxis dataKey="hour" tick={{ fontSize: 9, fill: 'rgba(255,255,255,0.45)' }} />
                  <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} domain={[0, 100]} unit="%" />
                  <Tooltip
                    contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }}
                    labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
                  />
                  <Line type="monotone" dataKey="batterySoc" stroke="#c4b5fd" strokeWidth={2.5} dot={{ r: 2 }} name="Avg Battery SOC (%)" />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="glass-card p-5">
              <h3 className="text-sm font-medium text-white/80 mb-1">Grid Price Forecast</h3>
              <p className="text-xs text-white/45 mb-4">Electricity pricing tiers over the horizon — MPC shifts imports to cheapest periods</p>
              <BarChartDefs
                prefix="price"
                series={[
                  { key: 'peak', color: '#f87171' },
                  { key: 'off-peak', color: '#60a5fa' },
                  { key: 'standard', color: '#fbbf24' },
                ]}
              />
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={priceForecast}>
                  <BarChartGrid />
                  <XAxis dataKey="hour" axisLine={false} tickLine={false} tick={{ ...barAxisTick, fontSize: 9 }} />
                  <YAxis axisLine={false} tickLine={false} tick={barAxisTick} unit="$" />
                  <Tooltip cursor={false} content={BarChartTooltip} />
                  <Bar dataKey="price" name="Price ($/kWh)" radius={[6, 6, 0, 0]} activeBar={barActiveProps('price')}>
                    {priceForecast.map((entry, i) => (
                      <Cell
                        key={i}
                        fill={barFill('price', entry.tier === 'peak' ? 'peak' : entry.tier === 'off-peak' ? 'off-peak' : 'standard')}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Per-building first-step actions */}
          <div className="glass-card p-5">
            <h3 className="text-sm font-medium text-white/80 mb-1">Current Step Decisions — All Buildings</h3>
            <p className="text-xs text-white/45 mb-4">What the optimizer decided for each building right now, and why</p>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              {buildingPlans.map((step) => {
                const bConfig = engine.config.buildings.find((b) => b.id === step.buildingId);
                const socPct = (step.plannedBatterySoc / (bConfig?.batteryCapacity || 40)) * 100;
                return (
                  <div key={step.buildingId} className="bg-white/[0.04] rounded-lg p-3 border border-white/[0.08]">
                    <div className="text-xs text-violet-300 font-medium mb-1">{bConfig?.agentLabel || step.buildingId}</div>
                    <div className="text-[10px] text-white/45 mb-2">{bConfig?.name}</div>
                    <div className="flex items-center gap-1.5 mb-2">
                      {step.action.type === 'charge_battery' && <Battery className="w-3.5 h-3.5 text-violet-300" />}
                      {step.action.type === 'discharge_battery' && <Battery className="w-3.5 h-3.5 text-amber-400" />}
                      {step.action.type === 'import_grid' && <TrendingDown className="w-3.5 h-3.5 text-red-400" />}
                      {step.action.type === 'export_grid' && <TrendingUp className="w-3.5 h-3.5 text-violet-400" />}
                      {step.action.type === 'use_solar' && <Sun className="w-3.5 h-3.5 text-amber-400" />}
                      <span className="text-[11px] text-white/80 font-medium">{step.action.type.replace(/_/g, ' ')}</span>
                    </div>
                    <div className="text-[10px] text-white/55 leading-tight mb-2">{step.reason}</div>
                    <div className="flex justify-between text-[10px] text-white/45">
                      <span>SOC: {socPct.toFixed(0)}%</span>
                      <span>{step.solarForecast.toFixed(1)}kW solar</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optimization details */}
          <div className="glass-card p-5 bg-violet-500/5 border-violet-500/20">
            <div className="flex items-start gap-3">
              <Brain className="w-5 h-5 text-violet-300 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-medium text-violet-200 mb-2">How the MPC Optimizer Works</h3>
                <p className="text-xs text-white/55 leading-relaxed mb-2">
                  At each 15-minute timestep, the optimizer forecasts solar generation, demand, and grid prices for the
                  next {horizonHours} hours across all 5 buildings. It then solves a greedy-forward-pass optimization
                  that minimizes total cost while respecting battery SOC limits, charge/discharge rate caps, and energy
                  sharing constraints.
                </p>
                <p className="text-xs text-white/55 leading-relaxed mb-2">
                  <strong className="text-violet-300">Key optimization decisions:</strong>
                </p>
                <ul className="text-xs text-white/55 space-y-1 ml-4">
                  <li className="flex items-start gap-1.5"><ArrowRight className="w-3 h-3 text-violet-400 mt-0.5 shrink-0" /> Pre-charges batteries from grid during off-peak hours when future prices are higher</li>
                  <li className="flex items-start gap-1.5"><ArrowRight className="w-3 h-3 text-violet-400 mt-0.5 shrink-0" /> Discharges batteries during peak pricing to avoid expensive grid imports</li>
                  <li className="flex items-start gap-1.5"><ArrowRight className="w-3 h-3 text-violet-400 mt-0.5 shrink-0" /> Matches energy sharing: surplus buildings send to largest-deficit neighbors first</li>
                  <li className="flex items-start gap-1.5"><ArrowRight className="w-3 h-3 text-violet-400 mt-0.5 shrink-0" /> Holds battery charge when future solar surplus is expected (avoids wasted grid charging)</li>
                  <li className="flex items-start gap-1.5"><ArrowRight className="w-3 h-3 text-violet-400 mt-0.5 shrink-0" /> Imports from grid instead of discharging when current price is lower than future price</li>
                </ul>
              </div>
            </div>
          </div>
        </>
      )}

      {!plan && !optimizing && (
        <div className="flex flex-col items-center justify-center h-[40vh] text-center">
          <Zap className="w-12 h-12 text-white/30 mb-4" />
          <p className="text-lg text-white/55">Click "Solve MPC Optimization" to see the optimal plan</p>
          <p className="text-sm text-white/45 mt-1">
            The optimizer will compute the best action sequence for the next {horizonHours} hours
          </p>
        </div>
      )}
    </div>
  );
}

function formatEvalValue(value: unknown): string {
  return typeof value === 'number' ? value.toFixed(1) : '—';
}

interface ClusterEvalRow {
  reward: number;
  baselineReward: number;
  cost: number;
  baselineCost: number;
  energyShared: number;
}

/**
 * The notebook's eval block holds cluster-level numbers copied into every
 * building type. Extract one representative row and report whether the
 * solar-utilization / renewable-share fields are real (v2 files) or
 * 0.0 placeholders (v3 files).
 */
function extractClusterEval(evalBlock: Record<string, unknown>): (ClusterEvalRow & { hasUtilMetrics: boolean }) | null {
  const entries = Object.values(evalBlock);
  if (entries.length === 0) return null;
  const first = entries[0] as Partial<ClusterEvalRow> & {
    solarUtilization?: number;
    renewableShare?: number;
  };
  if (
    typeof first.reward !== 'number' ||
    typeof first.baselineReward !== 'number' ||
    typeof first.cost !== 'number' ||
    typeof first.baselineCost !== 'number'
  ) {
    return null;
  }
  const hasUtilMetrics =
    (typeof first.solarUtilization === 'number' && first.solarUtilization !== 0) ||
    (typeof first.renewableShare === 'number' && first.renewableShare !== 0);
  return {
    reward: first.reward,
    baselineReward: first.baselineReward,
    cost: first.cost,
    baselineCost: first.baselineCost,
    energyShared: typeof first.energyShared === 'number' ? first.energyShared : 0,
    hasUtilMetrics,
  };
}

function pctChange(now: number, before: number): string {
  if (before === 0) return '—';
  const pct = (now / before - 1) * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

function ClusterEvalSummary({ evalBlock }: { evalBlock: Record<string, unknown> }) {
  const row = extractClusterEval(evalBlock);
  if (!row) return null;
  return (
    <div className="mb-3 rounded-lg border border-white/[0.07] bg-white/[0.03] p-3">
      <div className="text-[10px] uppercase tracking-wide text-white/40 mb-2">
        Eval — default cluster over 2 days
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-xs">
        <div>
          <div className="text-white/45">Trained reward</div>
          <div className="text-emerald-200 font-medium">{formatEvalValue(row.reward)}</div>
        </div>
        <div>
          <div className="text-white/45">Baseline reward</div>
          <div className="text-white/70 font-medium">{formatEvalValue(row.baselineReward)}</div>
        </div>
        <div>
          <div className="text-white/45">Reward change</div>
          <div className="text-emerald-300 font-medium">{pctChange(row.reward, row.baselineReward)}</div>
        </div>
        <div>
          <div className="text-white/45">Grid cost</div>
          <div className="text-amber-200 font-medium">${formatEvalValue(row.cost)}</div>
        </div>
        <div>
          <div className="text-white/45">Baseline cost</div>
          <div className="text-white/70 font-medium">${formatEvalValue(row.baselineCost)}</div>
        </div>
        <div>
          <div className="text-white/45">Cost change</div>
          <div className={`font-medium ${row.cost <= row.baselineCost ? 'text-emerald-300' : 'text-red-300'}`}>
            {pctChange(row.cost, row.baselineCost)}
          </div>
        </div>
        <div>
          <div className="text-white/45">Energy shared</div>
          <div className="text-sky-200 font-medium">{formatEvalValue(row.energyShared)} kWh</div>
        </div>
      </div>
      {!row.hasUtilMetrics && (
        <div className="mt-2 text-[10px] text-white/35">
          Solar utilization and renewable share are not reported by this model file.
        </div>
      )}
    </div>
  );
}

function TrainedModelManager({
  marlModel,
  modelVersions,
  uploadMarlModel,
  activateMarlModel,
}: {
  marlModel: LoadedMarlModel | null;
  modelVersions: MarlModelRow[];
  uploadMarlModel: (label: string, weights: unknown, buildingTypes: string[], evalSummary: Record<string, unknown>, trainedSteps: number | null, baseRules: string | null) => Promise<boolean>;
  activateMarlModel: (id: string) => Promise<boolean>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ file: MarlModelFile; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onFileChosen = async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      const parsed = parseMarlModel(JSON.parse(text));
      setPending({ file: parsed.file, label: file.name.replace(/\.json$/i, '') });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the model file');
      setPending(null);
    }
  };

  const confirmPublish = async () => {
    if (!pending) return;
    setBusy(true);
    const types = Object.keys(pending.file.policies);
    const baseRulesType = (pending.file as { baseRules?: { type?: string } }).baseRules?.type ?? null;
    const ok = await uploadMarlModel(
      pending.label,
      pending.file,
      types,
      (pending.file.eval ?? {}) as Record<string, unknown>,
      pending.file.trainedSteps ?? null,
      baseRulesType
    );
    setBusy(false);
    if (ok) {
      setPending(null);
    } else {
      setError('Publishing failed — please try again');
    }
  };

  const activeRow = modelVersions.find((v) => v.active);
  const hasVersions = modelVersions.length > 0;

  return (
    <div className="glass-card p-5">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h3 className="text-sm font-medium text-white/90 flex items-center gap-2">
            <Brain className="w-4 h-4 text-emerald-300" />
            Trained Model
          </h3>
          <p className="text-xs text-white/45 mt-1">
            Train in the Colab notebook (notebooks/marl_training_colab.ipynb), download marl_model.json, and publish
            it here. The published version is used by everyone. Until then, the built-in rule-based policy runs.
          </p>
        </div>
        <div className="shrink-0">
          {marlModel ? (
            <span className="text-[11px] px-2.5 py-1 rounded-full border border-emerald-300/30 bg-emerald-300/10 text-emerald-200">
              Active: v{activeRow?.version ?? '—'} · {marlModel.coveredTypes.length} type{marlModel.coveredTypes.length === 1 ? '' : 's'}
            </span>
          ) : (
            <span className="text-[11px] px-2.5 py-1 rounded-full border border-white/15 bg-white/[0.04] text-white/55">
              Built-in Rules
            </span>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFileChosen(f);
          e.target.value = '';
        }}
      />

      {!pending && (
        <button
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-2 px-4 py-2 rounded-xl border border-emerald-300/25 bg-emerald-300/10 text-emerald-200 text-sm font-medium hover:bg-emerald-300/20 transition-colors"
        >
          <Upload className="w-4 h-4" />
          Upload trained model (marl_model.json)
        </button>
      )}

      {error && (
        <div className="mt-3 text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
          {error}
        </div>
      )}

      {pending && (
        <div className="mt-3 rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-4">
          <div className="text-sm text-white/85 font-medium mb-1">Review before publishing</div>
          <div className="text-xs text-white/55 mb-3">
            {pending.label} · covers {Object.keys(pending.file.policies).length} building type
            {Object.keys(pending.file.policies).length === 1 ? '' : 's'} ({Object.keys(pending.file.policies).join(', ')})
            {pending.file.trainedSteps ? ` · ${pending.file.trainedSteps.toLocaleString()} training steps` : ''}
          </div>
          {pending.file.eval && Object.keys(pending.file.eval).length > 0 && (
            <ClusterEvalSummary evalBlock={pending.file.eval as Record<string, unknown>} />
          )}
          <div className="flex items-center gap-2">
            <button
              onClick={confirmPublish}
              disabled={busy}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-400/20 border border-emerald-300/30 text-emerald-100 text-sm font-medium hover:bg-emerald-400/30 transition-colors disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busy ? 'Publishing…' : 'Publish to everyone'}
            </button>
            <button
              onClick={() => setPending(null)}
              disabled={busy}
              className="px-4 py-2 rounded-xl border border-white/15 text-white/60 text-sm hover:bg-white/[0.05] transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {hasVersions && (
        <div className="mt-5">
          <div className="flex items-center gap-2 mb-2 text-xs text-white/45">
            <History className="w-3.5 h-3.5" />
            Version history
          </div>
          <div className="space-y-1.5">
            {modelVersions.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-xs text-white/80 truncate">
                    v{v.version} · {v.label}
                    {v.active && (
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-300/15 text-emerald-200 border border-emerald-300/25">
                        active
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-white/40">
                    {v.building_types?.length ?? 0} types
                    {v.base_rules ? ` · ${v.base_rules === 'price-aware' ? 'price-aware rules' : 'legacy rules'}` : ''}
                    {' · '}{new Date(v.created_at).toLocaleString()}
                  </div>
                </div>
                {!v.active && (
                  <button
                    onClick={() => activateMarlModel(v.id)}
                    className="shrink-0 flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg border border-white/15 text-white/70 hover:bg-white/[0.06] transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Revert to this
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
