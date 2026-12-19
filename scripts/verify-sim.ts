// Headless verification of the simulation physics (not part of the app build).
// Run via: node scripts/run-verify-sim.mjs (bundles with esbuild to handle the
// "@/..." path alias and the Vite-only import.meta.env global).
import { SimulationEngine } from '../src/simulation/engine';
import { DEFAULT_CONFIG, buildingDemand, realDemandCurve, typePeak } from '../src/simulation/config';
import { DEMAND_DATA, SOLAR_DATA, DATA_PROVENANCE } from '../src/simulation/realData';
import { buildDataSources } from '../src/lib/persistence';
import type { SimulationStep } from '../src/types';

// ===== Real-data profile checks =====

const realProfileChecks: string[] = [];
let realProfileOk = true;

const profileTypes = Object.keys(DEMAND_DATA.profiles);
if (profileTypes.length < 11) {
  realProfileOk = false;
  realProfileChecks.push(`expected >= 11 UCI type profiles, found ${profileTypes.length}`);
}

for (const type of profileTypes) {
  const weekday = realDemandCurve(type, 'weekday');
  const weekend = realDemandCurve(type, 'weekend');
  if (!weekday || !weekend) { realProfileOk = false; realProfileChecks.push(`${type}: missing curve`); continue; }
  const peak = typePeak(type);
  const scaledPeak = Math.max(...weekday.curve) * (peak / weekday.peakKw);
  // Scaled real curve must peak at (approximately) the type's configured peak
  if (Math.abs(scaledPeak - peak) > peak * 0.02) {
    realProfileOk = false;
    realProfileChecks.push(`${type}: scaled peak ${scaledPeak.toFixed(2)} != configured peak ${peak.toFixed(2)}`);
  }
  if (weekday.curve.some((v) => !isFinite(v) || v < 0) || weekend.curve.some((v) => !isFinite(v) || v < 0)) {
    realProfileOk = false;
    realProfileChecks.push(`${type}: non-finite or negative curve values`);
  }
}

// buildingDemand must agree with the real curve when source is default/'real'
for (const b of DEFAULT_CONFIG.buildings.slice(0, 5)) {
  const real = realDemandCurve(b.type, 'weekday');
  if (!real) continue;
  const peak = typePeak(b.type);
  const scale = real.peakKw > 0 ? peak / real.peakKw : 1;
  for (const hour of [0, 6.5, 12, 18.25, 23]) {
    const viaEngine = buildingDemand(b, hour, 0, 42, false);
    const h0 = Math.floor(hour) % 24;
    const h1 = (h0 + 1) % 24;
    const frac = hour - Math.floor(hour);
    const expected = Math.max(0.5, (real.curve[h0] * (1 - frac) + real.curve[h1] * frac) * scale);
    if (Math.abs(viaEngine - expected) > 0.01) {
      realProfileOk = false;
      realProfileChecks.push(`${b.type}@${hour}h: engine=${viaEngine.toFixed(3)} expected=${expected.toFixed(3)}`);
    }
  }
}

// Solar profiles sanity: 12 x 24 monthly matrix, non-negative, some daylight
const solarLocs = Object.values(SOLAR_DATA.locations);
if (solarLocs.length === 0) { realProfileOk = false; realProfileChecks.push('no ERA5 solar locations'); }
for (const loc of solarLocs) {
  if (loc.monthlyByHour.length !== 12 || loc.monthlyByHour.some((r) => r.length !== 24)) {
    realProfileOk = false; realProfileChecks.push(`${loc.label}: malformed monthly matrix`);
  }
  if (loc.typicalDay.some((v) => !isFinite(v) || v < 0)) {
    realProfileOk = false; realProfileChecks.push(`${loc.label}: invalid typicalDay`);
  }
  if (Math.max(...loc.typicalDay) <= 0) {
    realProfileOk = false; realProfileChecks.push(`${loc.label}: typicalDay has no daylight`);
  }
}

// Provenance builder reflects per-building sources
const dsDefault = buildDataSources(DEFAULT_CONFIG, { latitude: 13.08, longitude: 80.27 });
const allReal = Object.values(dsDefault.demand).every((k) => k === DATA_PROVENANCE.demand.key);
if (!allReal) { realProfileOk = false; realProfileChecks.push('default config not stamped as UCI-sourced'); }
if (dsDefault.solar !== DATA_PROVENANCE.solar.key) { realProfileOk = false; realProfileChecks.push('solar provenance key wrong'); }

console.log(`--- real data profiles --- ${realProfileOk ? 'OK' : 'FAIL'}`);
for (const c of realProfileChecks) console.log(`  ! ${c}`);
console.log(`  demand types=${profileTypes.length} solar locations=${solarLocs.length}`);
if (!realProfileOk) process.exit(1);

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
