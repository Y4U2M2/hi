// Acceptance test entry (bundled by run-acceptance.mjs): drives the app's own
// SimulationEngine with training-matched inputs and prints the champion-table
// ingredient rows for day seeds 0-5, 2-day episodes.
import fs from 'node:fs';
import path from 'node:path';
import { SimulationEngine } from '@/simulation/engine';
import { DEFAULT_CONFIG, cloudCoverAt } from '@/simulation/config';
import { DEFAULT_LOCATION } from '@/simulation/realWeather';
import { parseMarlModel, type MarlModelFile } from '@/agents/marlModel';

const DAY_SEEDS = [0, 1, 2, 3, 4, 5];
const STEPS = 192; // 2 days x 96 quarter-hours, same as the notebook's EP_STEPS

interface Row {
  cloud: number;
  reward: number;
  gridCost: number;
  peakImport: number;
  solarUsed: number;
  solarWasted: number;
  shared: number;
  gridImport: number;
  batteryWear: number;
  unmet: number;
}

const REWARD_W = DEFAULT_CONFIG.rewardWeights;

function runEpisode(mode: 'baseline' | 'marl', daySeed: number, modelJson: unknown): Row {
  const engine = new SimulationEngine({ ...DEFAULT_CONFIG, mode });
  const loaded = modelJson ? parseMarlModel(modelJson) : null;
  engine.attachMarlModel(loaded);
  // Training-matched inputs (same as the notebook's episodes):
  // - Solar: FIRST location in solar-profiles.json (Chennai = the app default),
  //   its typicalDay (year-average) ERA5 curve.
  // - Cloud: fixed per day, drawn from the day seed (day_count*7 after rollover),
  //   variability 0.15, exactly the engine's own convention.
  // - Demand: UCI weekday curves; noise seed base fixed at 42 like the notebook,
  //   plus day count plus the building index (id.charCodeAt(4) === index for BLD-nn).
  engine.demandSeedBase = 42;
  engine.solarLocation = {
    latitude: DEFAULT_LOCATION.latitude,
    longitude: DEFAULT_LOCATION.longitude,
    month: 0,
    typicalDay: true,
  };
  engine.reset(daySeed);
  for (let i = 0; i < STEPS; i++) engine.step();
  const m = engine.computeMetricsFromHistory(engine.history);
  // Notebook accounting: grid cost = imports at price (no export credit),
  // reward = the notebook's exact ingredient sum, peak = import summed over
  // 17-21h steps. The app's own totals are reported alongside.
  let costNoCredit = 0, rewardNb = 0, peakImport = 0;
  let solarUsedNb = 0, solarWastedNb = 0, sharedNb = 0, wearNb = 0;
  for (const s of engine.history) {
    const price = s.gridPrice;
    costNoCredit += s.totalGridImport * price * 0.25;
    if (s.simTime >= 17 && s.simTime < 21) peakImport += s.totalGridImport * 0.25;
    let stepReward = 0;
    for (const b of s.buildings) {
      const demandServed = Math.max(0, b.demand - b.energySharedIn - b.gridImport - b.unmetDemand);
      const used = demandServed + b.battery.chargePower + b.energySharedOut + b.gridExport;
      const solarUtil = Math.max(0, Math.min(b.solarOutput, used));
      const curtailed = Math.max(0, b.solarOutput - solarUtil);
      const cyc = Math.abs(b.battery.chargePower) + Math.abs(b.battery.dischargePower);
      solarUsedNb += solarUtil * 0.25;
      solarWastedNb += curtailed * 0.25;
      wearNb += cyc * 0.25;
      const w = REWARD_W;
      stepReward += solarUtil * w.solarUtilization * 0.25
        + b.energySharedOut * w.energySharing * 0.25
        - b.gridImport * price * w.gridImportCost * 0.25
        - curtailed * w.solarCurtailment * 0.25
        - cyc * w.batteryDegradation * 0.25 * 0.01
        - (s.priceTier === 'peak' ? b.gridImport * w.peakDemand * 0.25 : 0)
        - b.unmetDemand * w.unmetDemand * 0.25;
    }
    rewardNb += stepReward;
    sharedNb += s.transfers.reduce((a, t) => a + t.amount, 0) * 0.25;
  }
  return {
    cloud: cloudCoverAt(0, daySeed, 0.15),
    reward: rewardNb,
    gridCost: costNoCredit,
    peakImport,
    solarUsed: solarUsedNb,
    solarWasted: solarWastedNb,
    shared: sharedNb,
    gridImport: m.totalGridImport,
    batteryWear: wearNb,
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

// Champion-as-v3 model file: the notebook's champion environment runs the
// built-in rule base through the v5 action selector with a zero residual, so
// its champion still shares/exports via the neutral logits. Baseline mode in
// the app has no sharing, so the acceptance test loads this file in marl mode
// to reproduce the notebook's champion columns.
function championAsV3Model(): unknown {
  const zeros = (rows: number, cols: number): number[][] =>
    Array.from({ length: rows }, () => Array(cols).fill(0));
  const flat = (n: number): number[] => Array(n).fill(0);
  return {
    format: 'marl-energy-v3',
    createdAt: 'acceptance-champion',
    obsDim: 15,
    actDim: 3,
    residualBatt: 1.0,
    residualPref: 3.0,
    baseRules: { type: 'legacy' },
    remainingSolar: Array.from({ length: 96 }, (_, k) => 1 - k / 96),
    policies: Object.fromEntries(
      DEFAULT_CONFIG.buildings.map((b) => [
        b.type,
        { w1: zeros(64, 15), b1: flat(64), w2: zeros(64, 64), b2: flat(64), w3: zeros(3, 64), b3: flat(3) },
      ])
    ),
  } satisfies MarlModelFile;
}

// --- old champion (notebook-parity: legacy rules + zero residual in marl mode) ---
const championRows = DAY_SEEDS.map((d) => runEpisode('marl', d, championAsV3Model()));
const champ = printBlock('OLD CHAMPION (legacy rules, zero residual — notebook parity)', championRows);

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
