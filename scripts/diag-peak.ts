/* Diagnostic: compare solar output between modes at the same hours. */
import { SimulationEngine } from '@/simulation/config';
import { SimulationEngine as Eng } from '@/simulation/engine';
import { DEFAULT_CONFIG } from '@/simulation/config';

function run(mode: 'baseline' | 'mpc') {
  const config = { ...DEFAULT_CONFIG, mode };
  const engine = new Eng(config);
  engine.reset(42);
  for (let i = 0; i < 96; i++) {
    const s = engine.step();
    if (Math.abs(s.simTime - 8.0) < 0.01) {
      console.log(`${mode} h=8: solar=${s.totalSolar.toFixed(2)} demand=${s.totalDemand.toFixed(2)} import=${s.totalGridImport.toFixed(2)} cloud=${engine.dayCloudCover.toFixed(3)}`);
    }
  }
}

run('baseline');
run('mpc');
