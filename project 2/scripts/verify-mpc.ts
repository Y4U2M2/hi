// Headless check of the MPC optimizer against the baseline over full days (not part of the app build)
import { SimulationEngine } from '../src/simulation/engine';
import { DEFAULT_CONFIG } from '../src/simulation/config';
import { loadMPCSolver } from '../src/agents/mpc';
import type { SimulationStep } from '../src/types';

async function main() {
  const solver = await loadMPCSolver();
  const seeds = [42, 7, 101, 2024, 555];

  for (const seed of seeds) {
    const results: Record<string, { cost: number; imported: number; unmet: number; shared: number; co2: number }> = {};
    let fallbackSteps = 0;
    let maxSolveMs = 0;
    let totalSolveMs = 0;

    for (const mode of ['baseline', 'mpc'] as const) {
      const engine = new SimulationEngine({ ...DEFAULT_CONFIG, mode });
      engine.attachMPCSolver(solver);
      engine.reset(seed);
      const history: SimulationStep[] = [];
      for (let i = 0; i < 96; i++) {
        if (mode === 'mpc') {
          const started = performance.now();
          const plan = engine.planMPC();
          const elapsed = performance.now() - started;
          maxSolveMs = Math.max(maxSolveMs, elapsed);
          totalSolveMs += elapsed;
          if (!plan) fallbackSteps++;
        }
        history.push(engine.step());
      }
      const m = engine.computeMetricsFromHistory(history);
      results[mode] = {
        cost: m.totalCost,
        imported: m.totalGridImport,
        unmet: m.unmetDemand,
        shared: m.totalEnergyShared,
        co2: m.totalCO2,
      };
    }

    const b = results.baseline;
    const p = results.mpc;
    console.log(
      `seed ${seed}: baseline cost $${b.cost.toFixed(2)} import ${b.imported.toFixed(1)} kWh | ` +
        `mpc cost $${p.cost.toFixed(2)} import ${p.imported.toFixed(1)} kWh unmet ${p.unmet.toFixed(2)} kWh shared ${p.shared.toFixed(1)} kWh`
    );
    console.log(
      `  mpc fallback steps ${fallbackSteps}, solve time avg ${(totalSolveMs / 96).toFixed(1)} ms, max ${maxSolveMs.toFixed(1)} ms`
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
