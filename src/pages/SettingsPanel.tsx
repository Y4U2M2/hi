import { Settings as SettingsIcon, RotateCcw, Download, FileText, FileJson, Battery, Sun, DollarSign, Zap, Award, History, Trash2, Upload, Calendar, Activity } from 'lucide-react';
import { useState, useEffect, useMemo } from 'react';
import type { SimulationConfig, BuildingConfig } from '@/types';
import type { SimulationEngine } from '@/simulation/engine';
import { DEFAULT_CONFIG, generateDefaultSchedule } from '@/simulation/config';
import { showToast } from '@/components/Toast';
import { deleteRun, listComparisons, type SavedRun, type SavedComparison } from '@/lib/persistence';
import { buildHistoryCSV, buildRunJSON, downloadFile } from '@/lib/export';
import type { WeatherLocation } from '@/simulation/realWeather';
import { BuildingConfigEditor } from '@/components/BuildingConfigEditor';
import { WeatherLocationPicker } from '@/components/WeatherLocationPicker';
import { SliderField } from '@/components/SliderField';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';

export function SettingsPanel({
  engine,
  config,
  onUpdateConfig,
  savedRuns,
  onRefreshSavedRuns,
  onLoadRunConfig,
  weatherLocation,
  onWeatherLocationChange,
  weatherIsReal,
}: {
  engine: SimulationEngine;
  config: SimulationConfig;
  onUpdateConfig: (partial: Partial<SimulationConfig>) => void;
  savedRuns: SavedRun[];
  onRefreshSavedRuns: () => void;
  onLoadRunConfig: (config: SimulationConfig) => void;
  weatherLocation: WeatherLocation;
  onWeatherLocationChange: (loc: WeatherLocation) => void;
  weatherIsReal: boolean;
}) {
  const [local, setLocal] = useState<SimulationConfig>({ ...config });
  const [comparisons, setComparisons] = useState<SavedComparison[]>([]);
  const [showSaved, setShowSaved] = useState(false);

  useEffect(() => {
    if (showSaved) listComparisons(20).then(setComparisons);
  }, [showSaved, savedRuns.length]);

  const update = (path: string, value: number | string) => {
    const updated = { ...local };
    if (path.includes('.')) {
      const [k1, k2] = path.split('.');
      (updated as any)[k1][k2] = parseFloat(value as string);
    } else {
      (updated as any)[path] = parseFloat(value as string);
    }
    setLocal(updated);
    onUpdateConfig(updated);
  };

  const resetDefaults = () => {
    setLocal({ ...DEFAULT_CONFIG });
    onUpdateConfig(DEFAULT_CONFIG);
    showToast('Settings reset to defaults', 'info');
  };

  const handleExportCSV = () => {
    const csv = buildHistoryCSV(engine);
    if (!csv) {
      showToast('No simulation data to export. Run the simulation first.', 'warning');
      return;
    }
    downloadFile(csv, `marl_energy_simulation_${Date.now()}.csv`, 'text/csv');
    showToast('CSV exported successfully', 'success');
  };

  const handleExportJSON = () => {
    if (engine.history.length === 0) {
      showToast('No simulation data to export. Run the simulation first.', 'warning');
      return;
    }
    downloadFile(buildRunJSON(engine, config), `marl_energy_run_${Date.now()}.json`, 'application/json');
    showToast('JSON export downloaded', 'success');
  };

  const handleExportReport = () => {
    const history = engine.history;
    if (history.length === 0) {
      showToast('No data for report. Run the simulation first.', 'warning');
      return;
    }
    const metrics = engine.computeMetrics();
    const report = generateReport(metrics, config, history.length);
    downloadFile(report, `marl_simulation_report_${Date.now()}.txt`, 'text/plain');
    showToast('Report downloaded', 'success');
  };

  const handleDeleteRun = async (id: string) => {
    const ok = await deleteRun(id);
    if (ok) {
      showToast('Run deleted', 'info');
      onRefreshSavedRuns();
    } else {
      showToast('Could not delete run', 'error');
    }
  };

  const handleLoadRun = (run: SavedRun) => {
    if (!run.config) {
      showToast('This run has no stored configuration', 'warning');
      return;
    }
    setLocal({ ...run.config });
    onLoadRunConfig(run.config);
    showToast(`Loaded configuration from "${run.label}"`, 'success');
  };

  const updateBuildings = (buildings: BuildingConfig[]) => {
    const updated = { ...local, buildings, numBuildings: buildings.length };
    setLocal(updated);
    onUpdateConfig(updated);
  };

  // Cluster demand comparison chart data
  const clusterChartData = useMemo(() => {
    return Array.from({ length: 24 }, (_, h) => {
      const point: Record<string, number | string> = { hour: `${String(h).padStart(2, '0')}:00` };
      for (const b of local.buildings) {
        const schedule = b.demand?.customSchedule && b.demand.customSchedule.length === 24
          ? b.demand.customSchedule
          : generateDefaultSchedule(b.type);
        const intensity = b.demand?.intensityMultiplier ?? 1;
        point[b.name] = parseFloat((schedule[h] * intensity).toFixed(1));
      }
      return point;
    });
  }, [local.buildings]);

  // Diversity score: measures how spread out the peak hours are
  const diversityScore = useMemo(() => {
    if (local.buildings.length <= 1) return 100;
    const peakHours = local.buildings.map((b) => {
      const schedule = b.demand?.customSchedule && b.demand.customSchedule.length === 24
        ? b.demand.customSchedule
        : generateDefaultSchedule(b.type);
      return schedule.indexOf(Math.max(...schedule));
    });
    const range = 24;
    let totalDistance = 0;
    let pairs = 0;
    for (let i = 0; i < peakHours.length; i++) {
      for (let j = i + 1; j < peakHours.length; j++) {
        const diff = Math.abs(peakHours[i] - peakHours[j]);
        totalDistance += Math.min(diff, range - diff);
        pairs++;
      }
    }
    const avgDistance = pairs > 0 ? totalDistance / pairs : 0;
    // Max possible avg distance for 24h is 12
    return Math.round((avgDistance / 6) * 100);
  }, [local.buildings]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <SettingsIcon className="w-5 h-5 text-violet-300" />
          <h2 className="text-lg font-semibold text-white/90">Simulation Configuration</h2>
        </div>
        <div className="flex gap-2">
          <button onClick={handleExportCSV} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.1] text-white/80 text-sm hover:bg-white/[0.08] transition-all"><Download className="w-4 h-4" />CSV</button>
          <button onClick={handleExportJSON} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.1] text-white/80 text-sm hover:bg-white/[0.08] transition-all"><FileJson className="w-4 h-4" />JSON</button>
          <button onClick={handleExportReport} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.1] text-white/80 text-sm hover:bg-white/[0.08] transition-all"><FileText className="w-4 h-4" />Report</button>
          <button onClick={resetDefaults} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm hover:bg-amber-500/20 transition-all"><RotateCcw className="w-4 h-4" />Reset</button>
        </div>
      </div>

      {/* Saved Runs & Comparisons */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-violet-300" />
            <h3 className="text-sm font-medium text-white/90">Saved Runs & Comparisons</h3>
            <span className="text-xs text-white/45">({savedRuns.length} runs)</span>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShowSaved((s) => !s)} className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.1] text-white/80 text-xs hover:bg-white/[0.08] transition-all">{showSaved ? 'Hide' : 'Show'}</button>
            <button onClick={onRefreshSavedRuns} className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.1] text-white/80 text-xs hover:bg-white/[0.08] transition-all">Refresh</button>
          </div>
        </div>
        {showSaved && (
          <div className="space-y-4">
            <div>
              <p className="text-xs text-white/45 mb-2">Runs are saved automatically when a 24h demo completes or a comparison finishes.</p>
              {savedRuns.length === 0 ? (
                <p className="text-sm text-white/45 italic py-4 text-center">No saved runs yet. Complete a demo run from the dashboard to save one.</p>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {savedRuns.map((run) => (
                    <div key={run.id} className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm text-white/90 truncate">{run.label}</p>
                        <p className="text-xs text-white/45">
                          <span className={run.mode === 'mpc' ? 'text-violet-300' : run.mode === 'marl' ? 'text-violet-200' : 'text-white/55'}>{run.mode.toUpperCase()}</span>
                          {' · '}${typeof run.metrics?.totalCost === 'number' ? run.metrics.totalCost.toFixed(2) : '—'}
                          {' · '}{typeof run.metrics?.peakGridDemand === 'number' ? `${run.metrics.peakGridDemand.toFixed(1)} kW peak` : ''}
                          {' · '}{new Date(run.created_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <button onClick={() => handleLoadRun(run)} title="Load this run's configuration" className="p-1.5 rounded-md bg-white/[0.06] border border-white/[0.1] text-white/55 hover:text-violet-200 hover:border-violet-500/40 transition-all"><Upload className="w-3.5 h-3.5" /></button>
                        <button onClick={() => handleDeleteRun(run.id)} title="Delete this run" className="p-1.5 rounded-md bg-white/[0.06] border border-white/[0.1] text-white/55 hover:text-red-400 hover:border-red-500/40 transition-all"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="text-xs text-white/45 mb-2">Saved three-way comparisons (Baseline vs MARL vs MPC)</p>
              {comparisons.length === 0 ? (
                <p className="text-sm text-white/45 italic py-2 text-center">No saved comparisons yet. Run the Baseline vs MARL page to save one.</p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {comparisons.map((cmp) => {
                    const candidates = [{ k: 'baseline', v: cmp.baseline?.totalCost }, { k: 'marl', v: cmp.marl?.totalCost }, { k: 'mpc', v: cmp.mpc?.totalCost }].filter((x) => typeof x.v === 'number') as { k: string; v: number }[];
                    candidates.sort((a, b) => a.v - b.v);
                    const best = candidates[0];
                    return (
                      <div key={cmp.id} className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2">
                        <div className="min-w-0">
                          <p className="text-sm text-white/90 truncate">{cmp.label}</p>
                          <p className="text-xs text-white/45">Baseline ${cmp.baseline?.totalCost?.toFixed(2) ?? '—'}{' · MARL '}{cmp.marl?.totalCost?.toFixed(2) ?? '—'}{' · MPC '}{cmp.mpc?.totalCost?.toFixed(2) ?? '—'}{best ? <span className="text-violet-400"> · best: {best.k}</span> : null}{' · '}{new Date(cmp.created_at).toLocaleString()}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Weather Location */}
      <WeatherLocationPicker
        location={weatherLocation}
        onChange={onWeatherLocationChange}
        isReal={weatherIsReal}
      />

      {/* Battery Settings */}
      <div className="glass-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Battery className="w-4 h-4 text-blue-400" />
          <h3 className="text-sm font-medium text-white/90">Battery Parameters</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SliderField label="Battery Efficiency" value={local.batteryEfficiency} min={0.5} max={1} step={0.01} onChange={(v) => update('batteryEfficiency', v)} format={(v) => `${(v * 100).toFixed(0)}%`} />
          <SliderField label="Min SOC" value={local.batteryMinSocPercent} min={0} max={50} step={5} onChange={(v) => update('batteryMinSocPercent', v)} format={(v) => `${v}%`} />
          <SliderField label="Max SOC" value={local.batteryMaxSocPercent} min={50} max={100} step={5} onChange={(v) => update('batteryMaxSocPercent', v)} format={(v) => `${v}%`} />
        </div>
      </div>

      {/* Grid & Pricing */}
      <div className="glass-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <DollarSign className="w-4 h-4 text-violet-300" />
          <h3 className="text-sm font-medium text-white/90">Grid Electricity Pricing (Time-of-Use)</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SliderField label="Off-Peak Price" value={local.gridPriceOffPeak} min={0.01} max={0.3} step={0.01} onChange={(v) => update('gridPriceOffPeak', v)} format={(v) => `$${v.toFixed(2)}/kWh`} />
          <SliderField label="Normal Price" value={local.gridPriceNormal} min={0.05} max={0.5} step={0.01} onChange={(v) => update('gridPriceNormal', v)} format={(v) => `$${v.toFixed(2)}/kWh`} />
          <SliderField label="Peak Price" value={local.gridPricePeak} min={0.1} max={1.0} step={0.01} onChange={(v) => update('gridPricePeak', v)} format={(v) => `$${v.toFixed(2)}/kWh`} />
        </div>
      </div>

      {/* Solar & Demand */}
      <div className="glass-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Sun className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-medium text-white/90">Solar & Demand Variability</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SliderField label="Solar Variability (Weather)" value={local.solarVariability} min={0} max={0.5} step={0.05} onChange={(v) => update('solarVariability', v)} format={(v) => `${(v * 100).toFixed(0)}%`} />
          <SliderField label="Demand Variability" value={local.demandVariability} min={0} max={0.5} step={0.05} onChange={(v) => update('demandVariability', v)} format={(v) => `${v}%`} />
          <SliderField label="Energy Sharing Limit" value={local.energySharingLimit} min={0} max={30} step={1} onChange={(v) => update('energySharingLimit', v)} format={(v) => `${v} kW`} />
        </div>
        {/* Weekend simulation toggle */}
        <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-pink-300" />
            <div>
              <span className="text-xs text-white/80">Weekend simulation</span>
              <p className="text-[10px] text-white/45 mt-0.5">When enabled, simulated Saturdays and Sundays use each building's weekend demand schedule.</p>
            </div>
          </div>
          <button
            onClick={() => {
              const updated = { ...local, enableWeekendSimulation: !local.enableWeekendSimulation };
              setLocal(updated);
              onUpdateConfig(updated);
            }}
            className={`relative w-11 h-6 rounded-full transition-all ${local.enableWeekendSimulation ? 'bg-pink-500/40' : 'bg-white/[0.08]'}`}
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white/90 transition-all ${local.enableWeekendSimulation ? 'left-5' : 'left-0.5'}`} />
          </button>
        </div>
      </div>

      {/* Emissions */}
      <div className="glass-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Zap className="w-4 h-4 text-red-400" />
          <h3 className="text-sm font-medium text-white/90">CO₂ Emission Factor</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SliderField label="Grid Emission Factor" value={local.gridEmissionFactor} min={0.1} max={1.0} step={0.01} onChange={(v) => update('gridEmissionFactor', v)} format={(v) => `${v.toFixed(2)} kg CO₂/kWh`} />
          <SliderField label="Time Step (minutes)" value={local.timeStepMinutes} min={5} max={60} step={5} onChange={(v) => update('timeStepMinutes', v)} format={(v) => `${v} min`} />
        </div>
        <p className="text-xs text-white/45 mt-3">Estimated emissions based on configurable grid emission factor. Not a measured real-world value.</p>
      </div>

      {/* Reward Weights */}
      <div className="glass-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Award className="w-4 h-4 text-pink-300" />
          <h3 className="text-sm font-medium text-white/90">Reward Function Weights</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SliderField label="Solar Utilization" value={local.rewardWeights.solarUtilization} min={0} max={3} step={0.1} onChange={(v) => update('rewardWeights.solarUtilization', v)} format={(v) => v.toFixed(1)} />
          <SliderField label="Energy Sharing" value={local.rewardWeights.energySharing} min={0} max={3} step={0.1} onChange={(v) => update('rewardWeights.energySharing', v)} format={(v) => v.toFixed(1)} />
          <SliderField label="Grid Import Cost" value={local.rewardWeights.gridImportCost} min={0} max={5} step={0.1} onChange={(v) => update('rewardWeights.gridImportCost', v)} format={(v) => v.toFixed(1)} />
          <SliderField label="Solar Curtailment" value={local.rewardWeights.solarCurtailment} min={0} max={3} step={0.1} onChange={(v) => update('rewardWeights.solarCurtailment', v)} format={(v) => v.toFixed(1)} />
          <SliderField label="Battery Degradation" value={local.rewardWeights.batteryDegradation} min={0} max={2} step={0.05} onChange={(v) => update('rewardWeights.batteryDegradation', v)} format={(v) => v.toFixed(2)} />
          <SliderField label="Peak Demand" value={local.rewardWeights.peakDemand} min={0} max={3} step={0.1} onChange={(v) => update('rewardWeights.peakDemand', v)} format={(v) => v.toFixed(1)} />
          <SliderField label="Unmet Demand" value={local.rewardWeights.unmetDemand} min={0} max={10} step={0.5} onChange={(v) => update('rewardWeights.unmetDemand', v)} format={(v) => v.toFixed(1)} />
        </div>
      </div>

      {/* Building Configuration */}
      <div className="glass-card p-5">
        <BuildingConfigEditor
          buildings={local.buildings}
          onChange={updateBuildings}
        />
      </div>

      {/* Cluster Demand Comparison Chart */}
      <div className="glass-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-violet-300" />
            <h3 className="text-sm font-medium text-white/90">Cluster Demand Comparison</h3>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-white/45">Diversity Score</span>
            <div className={`text-sm font-bold px-3 py-1 rounded-full ${
              diversityScore >= 70 ? 'bg-violet-500/15 text-violet-300 border border-violet-500/30'
              : diversityScore >= 40 ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              : 'bg-red-500/15 text-red-300 border border-red-500/30'
            }`}>
              {diversityScore}/100
            </div>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={clusterChartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
            <XAxis dataKey="hour" tick={{ fontSize: 9, fill: 'rgba(255,255,255,0.45)' }} interval={2} />
            <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} label={{ value: 'kW', angle: -90, position: 'insideLeft', style: { fill: 'rgba(255,255,255,0.45)', fontSize: 10 } }} />
            <Tooltip contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }} labelStyle={{ color: 'rgba(255,255,255,0.55)' }} />
            <Legend wrapperStyle={{ fontSize: '11px' }} />
            {local.buildings.map((b, i) => {
              const colors = ['#c4b5fd', '#fbbf24', '#f0abfc', '#a78bfa', '#f87171', '#60a5fa', '#fb923c', '#e879f9', '#94a3b8', '#facc15', '#818cf8', '#f9a8d4'];
              return (
                <Line key={b.id} type="monotone" dataKey={b.name} stroke={colors[i % colors.length]} strokeWidth={2} dot={false} />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
        <p className="text-xs text-white/45 mt-3">
          {diversityScore >= 70
            ? 'Well-spread demand peaks — buildings consume power at different times, reducing grid stress.'
            : diversityScore >= 40
            ? 'Moderate diversity — some buildings peak simultaneously. Consider shifting loads to spread peaks.'
            : 'Low diversity — most buildings peak at the same time, causing high grid demand spikes.'}
        </p>
      </div>
    </div>
  );
}

function generateReport(metrics: ReturnType<SimulationEngine['computeMetrics']>, config: SimulationConfig, steps: number): string {
  const date = new Date().toISOString();
  return `MARL ENERGY SIMULATION REPORT
============================
Generated: ${date}

PROJECT: Multi-Agent Reinforcement Learning for Coordinated Energy
         Management in Solar-Powered Building Clusters

STATUS: Simulation / Research Prototype
SDG 7: Affordable and Clean Energy

CONFIGURATION
--------------
Mode: ${config.mode}
Time Step: ${config.timeStepMinutes} minutes
Battery Efficiency: ${(config.batteryEfficiency * 100).toFixed(0)}%
Battery SOC Range: ${config.batteryMinSocPercent}% - ${config.batteryMaxSocPercent}%
Grid Prices: Off-Peak $${config.gridPriceOffPeak}/kWh, Normal $${config.gridPriceNormal}/kWh, Peak $${config.gridPricePeak}/kWh
Solar Variability: ${(config.solarVariability * 100).toFixed(0)}%
Demand Variability: ${(config.demandVariability * 100).toFixed(0)}%
Energy Sharing Limit: ${config.energySharingLimit} kW
Grid Emission Factor: ${config.gridEmissionFactor} kg CO2/kWh
Export Credit: 50% of the active grid price
Weekend Simulation: ${config.enableWeekendSimulation ? 'Enabled' : 'Disabled'}

BUILDINGS (${config.buildings.length})
----------
${config.buildings.map((b: BuildingConfig) => {
  const demandInfo = b.demand?.customSchedule ? ` [Custom schedule, intensity: ${b.demand.intensityMultiplier}x${b.demand.hasWeekendProfile ? ', weekend profile' : ''}]` : '';
  const solarInfo = b.solar ? ` [Orientation: ${b.solar.orientationShift ?? 0}h, Degradation: ${((b.solar.degradationFactor ?? 1) * 100).toFixed(0)}%]` : '';
  const batteryInfo = b.battery?.maxChargeRate ? ` [Charge: ${b.battery.maxChargeRate}kW, Discharge: ${b.battery.maxDischargeRate}kW, Init: ${b.battery.initialSocPercent ?? 20}%]` : '';
  return `${b.id} ${b.name} (${b.type}) — Solar: ${b.solarCapacity}kW, Battery: ${b.batteryCapacity}kWh, ${b.agentLabel}${demandInfo}${solarInfo}${batteryInfo}`;
}).join('\n')}

SIMULATION RESULTS (${steps} steps)
-------------------
Total Grid Import:      ${metrics.totalGridImport.toFixed(2)} kWh
Total Grid Export:      ${metrics.totalGridExport.toFixed(2)} kWh
Total Solar Generated:  ${metrics.totalSolarGenerated.toFixed(2)} kWh
Total Solar Utilized:    ${metrics.totalSolarUtilized.toFixed(2)} kWh
Total Solar Curtailed:   ${metrics.totalSolarCurtailed.toFixed(2)} kWh
Total Energy Shared:    ${metrics.totalEnergyShared.toFixed(2)} kWh
Total Energy Cost:       $${metrics.totalCost.toFixed(2)}
Peak Grid Demand:       ${metrics.peakGridDemand.toFixed(2)} kW
Avg Battery SOC:        ${metrics.avgBatterySoc.toFixed(1)}%
Solar Utilization:      ${metrics.solarUtilization.toFixed(1)}%
Renewable Share:        ${metrics.renewableShare.toFixed(1)}%
Total CO2 Emissions:     ${metrics.totalCO2.toFixed(2)} kg
Total Reward:           ${metrics.totalReward.toFixed(2)}
Unmet Demand:           ${metrics.unmetDemand.toFixed(2)} kWh

NOTE: All metrics are calculated from the simulation engine.
No real-world claims are made. The MARL policy uses a trained
model when one is active, otherwise the cooperative heuristic.

REWARD WEIGHTS
--------------
Solar Utilization:  ${config.rewardWeights.solarUtilization}
Energy Sharing:     ${config.rewardWeights.energySharing}
Grid Import Cost:   ${config.rewardWeights.gridImportCost}
Solar Curtailment:  ${config.rewardWeights.solarCurtailment}
Battery Degradation:${config.rewardWeights.batteryDegradation}
Peak Demand:        ${config.rewardWeights.peakDemand}
Unmet Demand:       ${config.rewardWeights.unmetDemand}
`;
}
