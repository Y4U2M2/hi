import type { SimulationEngine } from '@/simulation/engine';
import type { SimulationConfig } from '@/types';
import { buildDataSources } from './persistence';

/** CSV of the per-building, per-step history. Empty string when there is no data. */
export function buildHistoryCSV(engine: SimulationEngine): string {
  const history = engine.history;
  if (history.length === 0) return '';

  const headers = [
    'timestamp', 'building_id', 'building_name', 'solar_generation_kW',
    'demand_kW', 'battery_soc_kWh', 'battery_soc_pct',
    'battery_charge_kW', 'battery_discharge_kW',
    'grid_import_kW', 'grid_export_kW',
    'energy_shared_out_kW', 'energy_shared_in_kW',
    'action', 'reward', 'electricity_price',
  ];

  const rows: string[] = [headers.join(',')];
  for (const step of history) {
    for (const b of step.buildings) {
      const socPct = ((b.battery.soc / b.battery.capacity) * 100).toFixed(2);
      rows.push([
        step.timestamp,
        b.id,
        b.name,
        b.solarOutput.toFixed(3),
        b.demand.toFixed(3),
        b.battery.soc.toFixed(3),
        socPct,
        b.battery.chargePower.toFixed(3),
        b.battery.dischargePower.toFixed(3),
        b.gridImport.toFixed(3),
        b.gridExport.toFixed(3),
        b.energySharedOut.toFixed(3),
        b.energySharedIn.toFixed(3),
        b.action,
        b.reward.toFixed(4),
        step.gridPrice.toFixed(4),
      ].join(','));
    }
  }
  return rows.join('\n');
}

/** JSON export: config, aggregate metrics, and the full step history. */
export function buildRunJSON(engine: SimulationEngine, config: SimulationConfig): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      mode: engine.config.mode,
      dayCount: engine.dayCount,
      steps: engine.history.length,
      config,
      dataSources: buildDataSources(config, engine.solarLocation),
      metrics: engine.computeMetrics(),
      history: engine.history,
    },
    null,
    2
  );
}

/** Trigger a browser download for the given content. */
export function buildScenarioSummary(result: {
  config: { name: string; description: string };
  baseline: { totalGridImport: number; totalCost: number; totalCO2: number; renewableShare: number };
  marl: { totalGridImport: number; totalCost: number; totalCO2: number; renewableShare: number };
  mpc?: { totalGridImport: number; totalCost: number; totalCO2: number; renewableShare: number };
}): string {
  const mpc = result.mpc ?? result.marl;
  return [
    `ENERGYHIVE SCENARIO SUMMARY`,
    `Scenario: ${result.config.name}`,
    `Description: ${result.config.description}`,
    `Generated: ${new Date().toISOString()}`,
    '',
    'POLICY RESULTS',
    `Baseline — Grid import: ${result.baseline.totalGridImport.toFixed(2)} kWh | Cost: ${result.baseline.totalCost.toFixed(2)} | CO2: ${result.baseline.totalCO2.toFixed(2)} kg | Renewable: ${result.baseline.renewableShare.toFixed(1)}%`,
    `MARL — Grid import: ${result.marl.totalGridImport.toFixed(2)} kWh | Cost: ${result.marl.totalCost.toFixed(2)} | CO2: ${result.marl.totalCO2.toFixed(2)} kg | Renewable: ${result.marl.renewableShare.toFixed(1)}%`,
    `MPC — Grid import: ${mpc.totalGridImport.toFixed(2)} kWh | Cost: ${mpc.totalCost.toFixed(2)} | CO2: ${mpc.totalCO2.toFixed(2)} kg | Renewable: ${mpc.renewableShare.toFixed(1)}%`,
    '',
    'Assumption: exported electricity receives a 50% credit against the active grid price.',
    'This is a deterministic research simulation, not a real-world operational forecast.',
  ].join('\n');
}

export function downloadFile(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
