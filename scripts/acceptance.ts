// Acceptance test entry (bundled by run-acceptance.mjs): drives the app's own
// SimulationEngine with training-matched inputs and prints the champion-table
// ingredient rows for day seeds 0-5, 2-day episodes.
import fs from 'node:fs';
import { SimulationEngine } from '@/simulation/engine';
import { DEFAULT_CONFIG } from '@/simulation/config';
import { DEFAULT_LOCATION } from '@/simulation/realWeather';
import { parseMarlModel } from '@/agents/marlModel';

const DAY_SEEDS = [0, 1, 2, 3, 4, 5];
const STEPS = 192; // 2 days x 96 quarter-hours, same as the notebook's EP_STEPS

interface Row {
  reward: number;
  solarUsed: number;
  solarWasted: number;
  shared: number;
  gridImport: number;
  peakImport: number;
  gridCost: number;
  unmet: number;
}

function runEpisode(mode: 'baseline' | 'marl', daySeed: number, modelJson: unknown): Row {
  const engine = new SimulationEngine({ ...DEFAULT_CONFIG, mode });
  const loaded = modelJson ? parseMarlModel(modelJson) : null;
  engine.attachMarlModel(loaded);
  // Training-matched solar: the notebook read the FIRST location in
  // solar-profiles.json (Chennai — also the app's default location) and its
  // typicalDay (year-average) curve; the app normally uses the monthly curve.
  // typicalDay: true pins the engine to exactly what training saw.
  engine.solarLocation = {
    latitude: DEFAULT_LOCATION.latitude,
    longitude: DEFAULT_LOCATION.longitude,
    month: 0,
    typicalDay: true,
  };
  engine.reset(daySeed);
  for (let i = 0; i < STEPS; i++) engine.step();
  const m = engine.computeMetricsFromHistory(engine.history);
  return {
    reward: m.totalReward,
    solarUsed: m.totalSolarUtilized,
    solarWasted: m.totalSolarCurtailed,
    shared: m.totalEnergyShared,
    gridImport: m.totalGridImport,
    peakImport: m.peakGridDemand,
    gridCost: m.totalCost,
    unmet: m.unmetDemand,
  };
}

function avg(rows: Row[]): Row {
  const keys = Object.keys(rows[0]) as (keyof Row)[];
  return Object.fromEntries(
    keys.map((k) => [k, rows.reduce((s, r) => s + r[k], 0) / rows.length])
  ) as Row;
}

function printBlock(title: string, rows: Row[]) {
  const a = avg(rows);
  console.log(`\n=== ${title} ===`);
  console.log('seed | ' + Object.keys(a).join(' | '));
  for (let i = 0; i < rows.length; i++) {
    console.log(`${DAY_SEEDS[i]} | ` + Object.values(rows[i]).map((v) => v.toFixed(2)).join(' | '));
  }
  console.log('MEAN | ' + Object.values(a).map((v) => v.toFixed(2)).join(' | '));
  return a;
}

// --- old champion (baseline mode) ---
const championRows = DAY_SEEDS.map((d) => runEpisode('baseline', d, null));
const champ = printBlock('OLD CHAMPION (baseline mode, app engine)', championRows);

// --- new model (marl mode), when a model file is provided ---
const modelPath = process.env.ACCEPTANCE_MODEL;
if (modelPath) {
  const raw = JSON.parse(fs.readFileSync(modelPath, 'utf8'));
  const modelRows = DAY_SEEDS.map((d) => runEpisode('marl', d, raw));
  const mod = printBlock(`NEW MODEL (marl mode, ${path.basename(modelPath)})`, modelRows);
  console.log('\n=== DELTA (new model - champion), means ===');
  for (const k of Object.keys(champ) as (keyof Row)[]) {
    console.log(`${k}: ${(mod[k] - champ[k]).toFixed(2)}`);
  }
} else {
  console.log('\n(no model file passed — champion rows only; pass marl_model.json to add the new-model block)');
}
