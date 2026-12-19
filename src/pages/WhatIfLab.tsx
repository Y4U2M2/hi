import { useEffect, useMemo, useState } from 'react';
import { FlaskConical, Play, RotateCcw, TrendingDown, TrendingUp, Cloud, Sun, Battery, DollarSign, Download, Save } from 'lucide-react';
import type { SimulationEngine } from '@/simulation/engine';
import type { ScenarioConfig, ScenarioResult } from '@/types';
import { PRESET_SCENARIOS, runScenario } from '@/simulation/scenarios';
import { showToast } from '@/components/Toast';
import { downloadFile, buildScenarioSummary } from '@/lib/export';
import { listRuns, saveRun, buildDataSources, type SavedRun } from '@/lib/persistence';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';

export function WhatIfLab({ engine }: { engine: SimulationEngine }) {
  const [selectedScenario, setSelectedScenario] = useState<ScenarioConfig>(PRESET_SCENARIOS[0]);
  const [custom, setCustom] = useState<ScenarioConfig | null>(null);
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [running, setRunning] = useState(false);
  const [allResults, setAllResults] = useState<ScenarioResult[]>([]);
  const [savedScenarios, setSavedScenarios] = useState<SavedRun[]>([]);

  useEffect(() => {
    listRuns(50).then((runs) => setSavedScenarios(runs.filter((run) => run.run_type === 'scenario')));
  }, [result]);

  const activeScenario = custom || selectedScenario;

  const runActiveScenario = () => {
    setRunning(true);
    setTimeout(() => {
      const r = runScenario(activeScenario, engine.config, engine.mpcSolver);
      setResult(r);
      setRunning(false);
      saveRun(activeScenario.name, 'mpc', 'scenario', engine.config, r.mpc ?? r.marl, [], buildDataSources(engine.config, engine.solarLocation)).then((saved) => {
        if (saved) setSavedScenarios((current) => [saved, ...current].slice(0, 50));
      });
      showToast(`Scenario "${activeScenario.name}" complete`, 'success');
    }, 100);
  };

  const runAllScenarios = () => {
    setRunning(true);
    setTimeout(() => {
      const results = PRESET_SCENARIOS.map((s) => runScenario(s, engine.config, engine.mpcSolver));
      setAllResults(results);
      setResult(results[0]);
      Promise.all(results.map((scenarioResult) => saveRun(scenarioResult.config.name, 'mpc', 'scenario', engine.config, scenarioResult.mpc ?? scenarioResult.marl, [], buildDataSources(engine.config, engine.solarLocation)))).then((saved) => {
        setSavedScenarios(saved.filter((item): item is SavedRun => Boolean(item)).slice(0, 50));
      });
      setRunning(false);
      showToast('All scenarios complete', 'success');
    }, 100);
  };

  const comparisonData = useMemo(() => {
    if (!allResults.length) return [];
    return allResults.map((r) => ({
      name: r.config.name,
      baselineGrid: parseFloat(r.baseline.totalGridImport.toFixed(1)),
      marlGrid: parseFloat(r.marl.totalGridImport.toFixed(1)),
      mpcGrid: r.mpc ? parseFloat(r.mpc.totalGridImport.toFixed(1)) : 0,
      baselineCost: parseFloat(r.baseline.totalCost.toFixed(1)),
      marlCost: parseFloat(r.marl.totalCost.toFixed(1)),
      mpcCost: r.mpc ? parseFloat(r.mpc.totalCost.toFixed(1)) : 0,
    }));
  }, [allResults]);

  const radarData = useMemo(() => {
    if (!result) return [];
    const b = result.baseline;
    const m = result.marl;
    const mp = result.mpc || m;
    return [
      { metric: 'Solar Util', baseline: parseFloat(b.solarUtilization.toFixed(1)), marl: parseFloat(m.solarUtilization.toFixed(1)), mpc: parseFloat(mp.solarUtilization.toFixed(1)) },
      { metric: 'Renewable', baseline: parseFloat(b.renewableShare.toFixed(1)), marl: parseFloat(m.renewableShare.toFixed(1)), mpc: parseFloat(mp.renewableShare.toFixed(1)) },
      { metric: 'Grid Red.', baseline: 0, marl: parseFloat(((b.totalGridImport - m.totalGridImport) / Math.max(1, b.totalGridImport) * 100).toFixed(1)), mpc: parseFloat(((b.totalGridImport - mp.totalGridImport) / Math.max(1, b.totalGridImport) * 100).toFixed(1)) },
      { metric: 'Cost Red.', baseline: 0, marl: parseFloat(((b.totalCost - m.totalCost) / Math.max(1, b.totalCost) * 100).toFixed(1)), mpc: parseFloat(((b.totalCost - mp.totalCost) / Math.max(1, b.totalCost) * 100).toFixed(1)) },
      { metric: 'Sharing', baseline: parseFloat(b.totalEnergyShared.toFixed(1)), marl: parseFloat(m.totalEnergyShared.toFixed(1)), mpc: parseFloat(mp.totalEnergyShared.toFixed(1)) },
    ];
  }, [result]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="glass-card p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <FlaskConical className="w-5 h-5 text-pink-300" />
          <div>
            <span className="text-sm font-medium text-white/90">What-If Scenario Lab</span>
            <span className="text-[10px] text-white/45 bg-white/[0.04] px-2 py-0.5 rounded-full border border-white/[0.08] ml-2">
              Experimentation Module
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          {result && <button
            onClick={() => downloadFile(buildScenarioSummary(result), `${result.config.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-summary.txt`, 'text/plain')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.1] text-white/80 text-sm hover:bg-white/[0.08] transition-all"
          >
            <Download className="w-3.5 h-3.5" /> Export Summary
          </button>}
          <button
            onClick={runAllScenarios}
            disabled={running}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.1] text-white/80 text-sm hover:bg-white/[0.08] transition-all disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Run All Scenarios
          </button>
          <button
            onClick={runActiveScenario}
            disabled={running}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pink-500/15 border border-pink-500/30 text-pink-200 text-sm hover:bg-pink-500/25 transition-all disabled:opacity-50"
          >
            {running ? (
              <div className="w-3.5 h-3.5 border-2 border-pink-300 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            Run Scenario
          </button>
        </div>
      </div>

      {/* Scenario selector */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {PRESET_SCENARIOS.map((s) => (
          <button
            key={s.name}
            onClick={() => {
              setSelectedScenario(s);
              setCustom(null);
            }}
            className={`glass-card p-3 text-left transition-all ${
              selectedScenario.name === s.name && !custom
                ? 'border-pink-500/40 bg-pink-500/5'
                : 'hover:border-slate-600/40'
            }`}
          >
            <div className="flex items-center gap-1.5 mb-1">
              {s.cloudCover > 0.6 ? <Cloud className="w-3.5 h-3.5 text-white/55" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
              <span className="text-xs font-medium text-white/90">{s.name}</span>
            </div>
            <p className="text-[10px] text-white/45 leading-tight">{s.description}</p>
          </button>
        ))}
      </div>

      {/* Scenario result */}
      {result && (
        <>
          <div className="glass-card p-5 bg-gradient-to-br from-pink-500/5 to-violet-500/5 border-pink-500/20">
            <h3 className="text-sm font-medium text-white/90 mb-1">Scenario: {result.config.name}</h3>
            <p className="text-xs text-white/45 mb-4">{result.config.description}</p>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <ScenarioMetric
                label="Grid Import Reduction"
                baseline={result.baseline.totalGridImport}
                marl={result.marl.totalGridImport}
                mpc={result.mpc?.totalGridImport}
                unit="kWh"
                lowerIsBetter
              />
              <ScenarioMetric
                label="Cost Savings"
                baseline={result.baseline.totalCost}
                marl={result.marl.totalCost}
                mpc={result.mpc?.totalCost}
                unit="$"
                lowerIsBetter
              />
              <ScenarioMetric
                label="Solar Utilization"
                baseline={result.baseline.solarUtilization}
                marl={result.marl.solarUtilization}
                mpc={result.mpc?.solarUtilization}
                unit="%"
              />
              <ScenarioMetric
                label="CO₂ Reduction"
                baseline={result.baseline.totalCO2}
                marl={result.marl.totalCO2}
                mpc={result.mpc?.totalCO2}
                unit="kg"
                lowerIsBetter
              />
            </div>
          </div>

          {/* Radar chart */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="glass-card p-5">
              <h3 className="text-sm font-medium text-white/80 mb-4">Policy Performance Profile</h3>
              <ResponsiveContainer width="100%" height={280}>
                <RadarChart data={radarData}>
                  <PolarGrid stroke="#111827" />
                  <PolarAngleAxis dataKey="metric" tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.55)' }} />
                  <PolarRadiusAxis tick={{ fontSize: 8, fill: 'rgba(255,255,255,0.45)' }} angle={90} domain={[0, 100]} />
                  <Radar name="Baseline" dataKey="baseline" stroke="#fb923c" fill="#fb923c" fillOpacity={0.1} strokeWidth={1.5} />
                  <Radar name="MARL" dataKey="marl" stroke="#c4b5fd" fill="#c4b5fd" fillOpacity={0.15} strokeWidth={1.5} />
                  <Radar name="MPC" dataKey="mpc" stroke="#a78bfa" fill="#a78bfa" fillOpacity={0.2} strokeWidth={2} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </RadarChart>
              </ResponsiveContainer>
            </div>

            <div className="glass-card p-5">
              <h3 className="text-sm font-medium text-white/80 mb-4">Detailed Metrics Comparison</h3>
              <table className="w-full text-sm">
                <tbody>
                  {[
                    { label: 'Grid Import (kWh)', b: result.baseline.totalGridImport, m: result.marl.totalGridImport, mp: result.mpc?.totalGridImport ?? result.marl.totalGridImport, lower: true },
                    { label: 'Solar Utilized (kWh)', b: result.baseline.totalSolarUtilized, m: result.marl.totalSolarUtilized, mp: result.mpc?.totalSolarUtilized ?? result.marl.totalSolarUtilized, lower: false },
                    { label: 'Solar Curtailed (kWh)', b: result.baseline.totalSolarCurtailed, m: result.marl.totalSolarCurtailed, mp: result.mpc?.totalSolarCurtailed ?? result.marl.totalSolarCurtailed, lower: true },
                    { label: 'Energy Cost ($)', b: result.baseline.totalCost, m: result.marl.totalCost, mp: result.mpc?.totalCost ?? result.marl.totalCost, lower: true },
                    { label: 'Peak Grid (kW)', b: result.baseline.peakGridDemand, m: result.marl.peakGridDemand, mp: result.mpc?.peakGridDemand ?? result.marl.peakGridDemand, lower: true },
                    { label: 'Energy Shared (kWh)', b: result.baseline.totalEnergyShared, m: result.marl.totalEnergyShared, mp: result.mpc?.totalEnergyShared ?? result.marl.totalEnergyShared, lower: false },
                    { label: 'CO₂ (kg)', b: result.baseline.totalCO2, m: result.marl.totalCO2, mp: result.mpc?.totalCO2 ?? result.marl.totalCO2, lower: true },
                    { label: 'Renewable Share (%)', b: result.baseline.renewableShare, m: result.marl.renewableShare, mp: result.mpc?.renewableShare ?? result.marl.renewableShare, lower: false },
                  ].map((row) => {
                    const diff = row.mp - row.b;
                    const pct = row.b !== 0 ? (diff / row.b) * 100 : 0;
                    const better = row.lower ? diff < 0 : diff > 0;
                    return (
                      <tr key={row.label} className="border-b border-white/[0.04]">
                        <td className="py-2 text-white/55 text-xs">{row.label}</td>
                        <td className="py-2 text-right text-orange-300 font-mono text-xs">{row.b.toFixed(2)}</td>
                        <td className="py-2 text-right text-violet-200 font-mono text-xs">{row.m.toFixed(2)}</td>
                        <td className="py-2 text-right text-violet-300 font-mono text-xs font-medium">{row.mp.toFixed(2)}</td>
                        <td className={`py-2 text-right font-mono text-xs ${better ? 'text-violet-400' : 'text-red-400'}`}>
                          {pct >= 0 ? '+' : ''}{pct.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {savedScenarios.length > 0 && (
        <div className="glass-card p-5">
          <div className="flex items-center gap-2 mb-4"><Save className="w-4 h-4 text-violet-300" /><h3 className="text-sm font-medium text-white/80">Saved Scenario Results</h3><span className="text-xs text-white/45">({savedScenarios.length})</span></div>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-white/[0.1]"><th className="text-left py-2 text-xs text-white/45">Scenario</th><th className="text-right py-2 text-xs text-white/45">Grid Import (kWh)</th><th className="text-right py-2 text-xs text-white/45">Cost ($)</th><th className="text-right py-2 text-xs text-white/45">CO₂ (kg)</th><th className="text-right py-2 text-xs text-white/45">Renewable (%)</th></tr></thead><tbody>{savedScenarios.map((scenario) => <tr key={scenario.id} className="border-b border-white/[0.04]"><td className="py-2 text-white/80">{scenario.label}</td><td className="py-2 text-right text-violet-200 font-mono">{scenario.metrics.totalGridImport.toFixed(1)}</td><td className="py-2 text-right text-violet-300 font-mono">{scenario.metrics.totalCost.toFixed(2)}</td><td className="py-2 text-right text-amber-300 font-mono">{scenario.metrics.totalCO2.toFixed(1)}</td><td className="py-2 text-right text-white/80 font-mono">{scenario.metrics.renewableShare.toFixed(1)}%</td></tr>)}</tbody></table></div>
        </div>
      )}

      {/* All scenarios comparison */}
      {comparisonData.length > 0 && (
        <div className="glass-card p-5">
          <h3 className="text-sm font-medium text-white/80 mb-4">All Scenarios — Grid Import Comparison</h3>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={comparisonData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#111827" />
              <XAxis dataKey="name" tick={{ fontSize: 9, fill: 'rgba(255,255,255,0.45)' }} angle={-15} textAnchor="end" height={60} />
              <YAxis tick={{ fontSize: 10, fill: 'rgba(255,255,255,0.45)' }} />
              <Tooltip
                contentStyle={{ background: '#080c16', border: '1px solid rgba(167,139,250,0.25)', borderRadius: '8px', fontSize: '12px' }}
                labelStyle={{ color: 'rgba(255,255,255,0.55)' }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="baselineGrid" fill="#fb923c" name="Baseline Grid (kWh)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="marlGrid" fill="#c4b5fd" name="MARL Grid (kWh)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="mpcGrid" fill="#a78bfa" name="MPC Grid (kWh)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {!result && !running && (
        <div className="flex flex-col items-center justify-center h-[40vh] text-center">
          <FlaskConical className="w-12 h-12 text-white/30 mb-4" />
          <p className="text-lg text-white/55">Select a scenario and click "Run Scenario" to see results</p>
          <p className="text-sm text-white/45 mt-1">Each scenario runs a full 24-hour simulation under baseline, MARL, and MPC policies</p>
        </div>
      )}
    </div>
  );
}

function ScenarioMetric({
  label,
  baseline,
  marl,
  mpc,
  unit,
  lowerIsBetter,
}: {
  label: string;
  baseline: number;
  marl: number;
  mpc?: number;
  unit: string;
  lowerIsBetter?: boolean;
}) {
  const mp = mpc ?? marl;
  const diff = lowerIsBetter
    ? ((baseline - mp) / Math.max(0.01, baseline)) * 100
    : ((mp - baseline) / Math.max(0.01, baseline)) * 100;
  const improved = lowerIsBetter ? mp < baseline : mp > baseline;

  return (
    <div className="bg-white/[0.04] rounded-lg p-3 border border-white/[0.08]">
      <div className="text-xs text-white/45 mb-1">{label}</div>
      <div className={`text-2xl font-bold ${improved ? 'text-violet-400' : 'text-red-400'}`}>
        {Math.abs(diff).toFixed(1)}%
      </div>
      <div className="text-[10px] text-white/45 mt-1 space-y-0.5">
        <div className="flex justify-between"><span>Base</span><span className="text-orange-300">{baseline.toFixed(1)} {unit}</span></div>
        <div className="flex justify-between"><span>MARL</span><span className="text-violet-200">{marl.toFixed(1)} {unit}</span></div>
        {mpc !== undefined && (
          <div className="flex justify-between"><span className="text-violet-300/70">MPC</span><span className="text-violet-300 font-medium">{mpc.toFixed(1)} {unit}</span></div>
        )}
      </div>
    </div>
  );
}
