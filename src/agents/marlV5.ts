import type { MarlPolicyWeights } from '@/agents/marlModel';

/**
 * Runtime for "marl-energy-v3" models (price-aware base rules + learned
 * residual, 15 observations). Mirrors the v5 Colab training environment
 * (notebooks/marl_training_source.py) — parity-tested against its math.
 */

export const V5_FORMAT = 'marl-energy-v3';
export const V5_OBS_DIM = 15;
const DT_H = 0.25;
const STEPS_PER_DAY = 96;
export const MAX_BATT_POWER = 20; // kW, same constant as the simulation config
const SHARE_LIMIT = 15; // kW
const MAX_PRICE = 0.28; // peak price, used to normalise the price observation

export interface PriceAwareRules {
  type: 'price-aware';
  params: {
    cmax: number;
    socMax: number;
    dmax: number;
    resMorning: number;
    resAfternoon: number;
    resEvening: number;
    tgtOffpeak: number;
    gridCharge: number;
  };
  exportLogit: number;
  shareLogit: number;
  ratioClip: number;
}

export type BaseRulesBlock = PriceAwareRules | { type: 'legacy' };

export interface MarlV5ModelFile {
  format: string;
  createdAt: string;
  obsDim: number;
  actDim: number;
  residualBatt: number;
  residualPref: number;
  baseRules: BaseRulesBlock;
  policies: Record<string, MarlPolicyWeights>;
  /** Training irradiance curve (obs 14): fraction of the day's solar still to
   *  come, per quarter-hour — 96 values. */
  remainingSolar?: number[];
  eval?: Record<string, unknown>;
  trainedSteps?: number;
}

/** The parts of a model the v5 action selector actually reads. */
export interface V5PolicyInput {
  residualBatt: number;
  residualPref: number;
  baseRules: BaseRulesBlock;
  policies: Record<string, MarlPolicyWeights>;
  /** Fraction of the day's solar still to come, per quarter-hour (96 values).
   *  From the training notebook's irradiance curve — pass the model's own table
   *  so runtime sees exactly what training saw. */
  remainingSolar?: number[];
}

export type Tier = 'off-peak' | 'normal' | 'peak';
export function priceTier(hour: number): Tier {
  if (hour >= 0 && hour < 6) return 'off-peak';
  if (hour >= 17 && hour < 21) return 'peak';
  return 'normal';
}

function irradianceFactor(hour: number): number {
  if (hour < 6 || hour > 18.5) return 0;
  const x = (hour - 12.5) / 6.5;
  return Math.max(0, Math.min(1, Math.exp(-2.5 * x * x)));
}

// fraction of today's irradiance still to come, per quarter-hour
const REM_IRR: number[] = (() => {
  const irr = Array.from({ length: STEPS_PER_DAY }, (_, k) => irradianceFactor(k * DT_H));
  const total = irr.reduce((a, b) => a + b, 0);
  const out: number[] = new Array(STEPS_PER_DAY).fill(0);
  let run = 0;
  for (let k = STEPS_PER_DAY - 1; k >= 0; k--) {
    run += irr[k];
    out[k] = run / total;
  }
  return out;
})();

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Cluster state the v3 policy sees. Values come from the engine's own weather code. */
export interface ClusterState {
  hour: number;
  cloud: number; // 0..1 (solar multiplier = 1 - 0.7*cloud)
  gridPrice: number;
  buildings: {
    solar: number;
    demand: number;
    soc: number; // kWh
    capSolar: number;
    capBatt: number;
  }[];
}

/** 15 observations per building. Indices 0-11 are the original ones, 12-14 are new. */
export function buildObs(cs: ClusterState, remainingSolar?: number[]): number[][] {
  const rem = remainingSolar ?? REM_IRR;
  const n = cs.buildings.length;
  const surplus = cs.buildings.map((b) => b.solar - b.demand);
  const sumSurplus = surplus.reduce((a, b) => a + b, 0);
  const sumSolar = cs.buildings.reduce((a, b) => a + b.solar, 0);
  const sumDemand = cs.buildings.reduce((a, b) => a + b.demand, 0);
  const avgCap = cs.buildings.reduce((a, b) => a + b.capSolar, 0) / n;
  const h = cs.hour;
  const sod = Math.round(h / DT_H) % STEPS_PER_DAY;
  const hoursToPeak = (((17 - h) % 24) + 24) % 24;
  return cs.buildings.map((b, i) => {
    const capc = Math.max(1, b.capSolar);
    const ref = Math.max(1, avgCap * (n - 1) + b.capSolar);
    const nb = n > 1 ? (sumSurplus - surplus[i]) / (n - 1) : 0;
    return [
      h / 24,
      Math.sin((2 * Math.PI * h) / 24),
      Math.cos((2 * Math.PI * h) / 24),
      Math.min(1, b.solar / capc),
      Math.min(1, b.demand / capc),
      b.soc / b.capBatt,
      cs.gridPrice / MAX_PRICE,
      clamp(surplus[i] / capc, -1, 1),
      Math.min(1, sumSolar / ref),
      Math.min(1, sumDemand / ref),
      clamp(nb / Math.max(1, avgCap), -1, 1),
      Math.min(1, Math.max(0, surplus[i]) / SHARE_LIMIT),
      hoursToPeak / 24,
      cs.cloud,
      rem[sod],
    ];
  });
}

/** Raw base action [a0 (battery, pre-tanh), a1 (export logit), a2 (share logit)] for every building. */
export function baseActions(model: V5PolicyInput, cs: ClusterState): number[][] {
  const rules = model.baseRules;
  const h = cs.hour;
  const tier = priceTier(h);
  return cs.buildings.map((b) => {
    const s = b.solar - b.demand;
    if (rules.type === 'legacy') {
      // the app's original rule-based champion
      const socPct = (b.soc / b.capBatt) * 100;
      const a = [0, 0, 0];
      if (s > 0.1) {
        if (socPct < 100) a[0] = Math.min(s, 10) / MAX_BATT_POWER;
        else a[1] = 4.0;
      } else if (s < -0.1) {
        if (socPct > 20) a[0] = -Math.min(-s, 10) / MAX_BATT_POWER;
      }
      return a;
    }
    const p = rules.params;
    const sp = b.soc / b.capBatt;
    const pos = s > 0.1, neg = s < -0.1;
    let kw = 0;
    if (pos && sp < p.socMax) kw += Math.min(s, p.cmax * b.capBatt);
    if (tier === 'peak') {
      if (neg && sp > 0.2) kw -= Math.min(-s, p.dmax * b.capBatt);
    } else if (tier === 'normal') {
      const res = h < 12 ? p.resMorning : h < 17 ? p.resAfternoon : p.resEvening;
      if (neg && sp > res) kw -= Math.min(-s, p.dmax * b.capBatt);
    } else {
      if (sp < p.tgtOffpeak) kw += p.gridCharge * b.capBatt;
    }
    const ratio = clamp(kw / MAX_BATT_POWER, -rules.ratioClip, rules.ratioClip);
    return [Math.atanh(ratio), pos ? rules.exportLogit : 0, pos ? rules.shareLogit : 0];
  });
}

function linear(w: number[][], b: number[], x: number[]): number[] {
  return w.map((row, i) => row.reduce((acc, v, j) => acc + v * x[j], b[i]));
}

/** Deterministic network output u (3 numbers) for one building. */
export function policyMean(p: MarlPolicyWeights, obs: number[]): number[] {
  const h1 = linear(p.w1, p.b1, obs).map(Math.tanh);
  const h2 = linear(p.w2, p.b2, h1).map(Math.tanh);
  return linear(p.w3, p.b3, h2);
}

/**
 * Final raw actions for the whole cluster. buildingTypes[i] is the type name of
 * building i (e.g. "Library"). Raw action semantics (same as v2):
 *   battery kW = tanh(a[0]) * 20 (positive = charge), exportPref = sigmoid(a[1]), sharePref = sigmoid(a[2]).
 */
export function selectActions(
  model: V5PolicyInput,
  cs: ClusterState,
  buildingTypes: string[]
): number[][] {
  const obs = buildObs(cs, model.remainingSolar);
  const base = baseActions(model, cs);
  return obs.map((o, i) => {
    const pol = model.policies[buildingTypes[i]];
    const u = pol ? policyMean(pol, o) : [0, 0, 0];
    return [
      base[i][0] + model.residualBatt * Math.tanh(u[0]),
      base[i][1] + model.residualPref * Math.tanh(u[1]),
      base[i][2] + model.residualPref * Math.tanh(u[2]),
    ];
  });
}
