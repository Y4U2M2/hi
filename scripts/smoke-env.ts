import { SimulationEngine } from '../src/simulation/engine.ts';
import { DEFAULT_CONFIG } from '../src/simulation/config.ts';

// Smoke test: run the app's real engine for two simulated days in MARL mode
// and check physical invariants (finite rewards, SOC bounds, sharing occurs).

const engine = new SimulationEngine(DEFAULT_CONFIG);
engine.setMode('marl');
engine.reset(123);

const totalSteps = 96 * 2;
let totalReward = 0;
let anySharing = false;
let minSoc = Infinity;
let maxSoc = -Infinity;

for (let i = 0; i < totalSteps; i++) {
  const step = engine.step();
  totalReward += step.clusterReward;
  if (step.totalEnergyShared > 0) anySharing = true;
  for (const b of step.buildings) {
    if (!Number.isFinite(b.reward)) throw new Error(`non-finite reward for ${b.id}`);
    if (b.battery.soc < -1e-9) throw new Error(`SOC below zero for ${b.id}`);
    if (b.battery.soc > b.battery.capacity + 1e-9) throw new Error(`SOC above capacity for ${b.id}`);
    minSoc = Math.min(minSoc, b.battery.soc);
    maxSoc = Math.max(maxSoc, b.battery.soc);
  }
}

console.log(`steps: ${totalSteps}`);
console.log(`total cluster reward: ${totalReward.toFixed(1)}`);
console.log(`sharing occurred: ${anySharing}`);
console.log(`SOC range observed: ${minSoc.toFixed(2)} - ${maxSoc.toFixed(2)} kWh`);

if (minSoc < 0) throw new Error('SOC went negative');
if (!anySharing) throw new Error('no sharing occurred in 2 days of MARL mode');

console.log('ALL INVARIANTS PASS');
