// Headless verification of the simulation physics (not part of the app build)
import { SimulationEngine } from '../src/simulation/engine';
import { DEFAULT_CONFIG } from '../src/simulation/config';
import type { SimulationStep } from '../src/types';

function run(mode: 'baseline' | 'marl' | 'mpc', label: string) {
  const engine = new SimulationEngine({ ...DEFAULT_CONFIG, mode });
  engine.reset(42);
  const steps: SimulationStep[] = [];
  for (let i = 0; i < 96; i++) steps.push(engine.step());

  // Energy balance: demand + charge + export + sharedOut + curtailment
  // must equal solar + discharge + import + sharedIn
  let supplied = 0, consumed = 0;
  for (const s of steps) {
    for (const b of s.buildings) {
      const dt = 0.25;
      supplied += (b.solarOutput + b.gridImport + b.battery.dischargePower) * dt;
      consumed += (b.demand + b.battery.chargePower + b.gridExport) * dt;
    }
  }
  const m = engine.computeMetricsFromHistory(steps);
  console.log(`--- ${label} ---`);
  console.log(`supplied=${supplied.toFixed(1)} consumed=${consumed.toFixed(1)} diff=${((supplied - consumed) / supplied * 100).toFixed(2)}%`);
  console.log(`solar=${m.totalSolarGenerated.toFixed(1)} utilized=${m.totalSolarUtilized.toFixed(1)} curtailed=${m.totalSolarCurtailed.toFixed(1)}`);
  console.log(`import=${m.totalGridImport.toFixed(1)} export=${m.totalGridExport.toFixed(1)} shared=${m.totalEnergyShared.toFixed(1)}`);
  console.log(`cost=$${m.totalCost.toFixed(2)} peak=${m.peakGridDemand.toFixed(1)}kW renew%=${m.renewableShare.toFixed(1)} unmet=${m.unmetDemand.toFixed(2)}`);

  // Sharing sanity
  const totalShared = steps.reduce((acc, s) => acc + s.transfers.reduce((a, t) => a + t.amount, 0), 0) * 0.25;
  console.log(`transfers kWh=${totalShared.toFixed(2)}`);
  return m;
}

const baseline = run('baseline', 'BASELINE');
const marl = run('marl', 'MARL');
const mpc = run('mpc', 'MPC');

console.log('--- comparison sanity ---');
console.log(`MPC cost < baseline: ${mpc.totalCost < baseline.totalCost} (${((baseline.totalCost - mpc.totalCost) / baseline.totalCost * 100).toFixed(1)}% saving)`);
console.log(`MARL cost < baseline: ${marl.totalCost < baseline.totalCost} (${((baseline.totalCost - marl.totalCost) / baseline.totalCost * 100).toFixed(1)}% saving)`);
console.log(`MPC peak < baseline: ${mpc.peakGridDemand < baseline.peakGridDemand}`);
