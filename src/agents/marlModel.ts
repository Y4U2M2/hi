import type { AgentObservation, AgentAction, BuildingConfig, BuildingState } from '@/types';
import type { PolicyContext } from '@/agents/policies';
import { V5_FORMAT, V5_OBS_DIM, type BaseRulesBlock, type MarlV5ModelFile } from '@/agents/marlV5';

/**
 * Trained MARL model runtime.
 *
 * A model file is a small JSON document (see notebooks/marl_training_colab.ipynb
 * for the training/export code). It holds one MLP policy per building type:
 *   policies[type] = { w1, b1, w2, b2, w3, b3 }  // 12 -> 64 -> 64 -> 3
 * Weights are row-major [out][in]. Hidden layers use tanh (matching the
 * notebook's PolicyNet). v2 is a RESIDUAL policy: the network outputs a bounded
 * correction on top of the champion rule-based action — zero correction output
 * means exactly the built-in rules' behavior.
 *
 * v3 (marl-energy-v3) extends v2 to 15 observations with price-aware base
 * rules and file-driven residual bounds (see marlV5.ts).
 */

export const MARL_FORMAT = 'marl-energy-v2';
export const OBS_DIM = 12;
export const ACT_DIM = 3;
export const SUPPORTED_FORMATS = [MARL_FORMAT, V5_FORMAT] as const;

/** Residual bounds — MUST match RESIDUAL_BATT / RESIDUAL_PREF in the notebook. */
export const RESIDUAL_BATT = 0.25;
export const RESIDUAL_PREF = 0.5;
export const MAX_BATT_POWER = 20;

export const OBS_FEATURES = [
  'hour_frac',
  'hour_sin',
  'hour_cos',
  'solar_frac',
  'demand_frac',
  'soc_frac',
  'price_frac',
  'surplus_frac',
  'cluster_renewable_frac',
  'cluster_demand_frac',
  'neighbor_surplus_mean_frac',
  'share_headroom_frac',
] as const;

export interface MarlPolicyWeights {
  w1: number[][]; b1: number[]; w2: number[][]; b2: number[]; w3: number[][]; b3: number[];
}

export interface MarlEvalMetrics {
  cost: number;
  baselineCost: number;
  solarUtilization: number;
  baselineSolarUtilization: number;
  energyShared: number;
  renewableShare: number;
  reward: number;
  baselineReward: number;
}

export interface MarlModelFile {
  format: string;
  createdAt: string;
  obsDim: number;
  actDim: number;
  residualBatt?: number;
  residualPref?: number;
  baseRules?: BaseRulesBlock;
  /** Fraction of the day's solar still to come, per quarter-hour (v3 models).
   *  Baked in from the training notebook's irradiance curve. */
  remainingSolar?: number[];
  policies: Record<string, MarlPolicyWeights>;
  eval?: Record<string, MarlEvalMetrics>;
  trainedSteps?: number;
}

export interface LoadedMarlModel {
  file: MarlModelFile;
  policies: Map<string, MarlPolicyWeights>;
  coveredTypes: string[];
  /** v3 (15 obs, price-aware base rules) when true; v2 (12 obs) otherwise. */
  isV3: boolean;
  residualBatt: number;
  residualPref: number;
  baseRules: BaseRulesBlock;
  /** v3 models carry the training irradiance curve (obs 14); undefined for v2. */
  remainingSolar?: number[];
}

export function parseMarlModel(json: unknown): LoadedMarlModel {
  const file = json as MarlModelFile;
  if (!file || (file.format !== MARL_FORMAT && file.format !== V5_FORMAT)) {
    throw new Error('Unrecognized model file format');
  }
  if (!file.policies || Object.keys(file.policies).length === 0) throw new Error('Model file has no policies');
  const policies = new Map<string, MarlPolicyWeights>();
  for (const [type, w] of Object.entries(file.policies)) {
    if (!w?.w1?.length || !w.w2?.length || !w.w3?.length) throw new Error(`Policy for "${type}" is incomplete`);
    policies.set(type, w);
  }
  const isV3 = file.format === V5_FORMAT;
  if (isV3 && file.obsDim !== V5_OBS_DIM) {
    throw new Error(`v3 model has obsDim ${file.obsDim}, expected ${V5_OBS_DIM}`);
  }
  const v5 = file as MarlV5ModelFile;
  return {
    file,
    policies,
    coveredTypes: Array.from(policies.keys()),
    isV3,
    residualBatt: isV3 ? (v5.residualBatt ?? 1.0) : RESIDUAL_BATT,
    residualPref: isV3 ? (v5.residualPref ?? 3.0) : RESIDUAL_PREF,
    baseRules: v5.baseRules ?? { type: 'legacy' },
    remainingSolar: isV3 && Array.isArray(v5.remainingSolar) && v5.remainingSolar.length === 96
      ? v5.remainingSolar
      : undefined,
  };
}

/** MLP forward pass (tanh hidden layers, raw linear output) — mirrors PolicyNet. */
function mlpForward(w: MarlPolicyWeights, input: number[]): number[] {
  const l1 = tanhLayer(w.w1, w.b1, input);
  const l2 = tanhLayer(w.w2, w.b2, l1);
  return linear(w.w3, w.b3, l2);
}

function tanhLayer(w: number[][], b: number[], x: number[]): number[] {
  return w.map((row, i) => Math.tanh(dot(row, x) + b[i]));
}

function linear(w: number[][], b: number[], x: number[]): number[] {
  return w.map((row, i) => dot(row, x) + b[i]);
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Raw model output (tanh-squashed on export side is NOT applied here). */
export function modelRawAction(model: LoadedMarlModel, buildingType: string, obs: number[]): number[] | null {
  const w = model.policies.get(buildingType);
  if (!w) return null;
  return mlpForward(w, obs);
}

/**
 * Observation vector. MUST stay identical to the training notebook's
 * build_observation — the model only understands this exact layout.
 */
export function buildObservationVector(
  obs: AgentObservation,
  solarCapacity: number,
  avgCapacity: number
): number[] {
  const hour = obs.time;
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return [
    hour / 24,
    Math.sin((2 * Math.PI * hour) / 24),
    Math.cos((2 * Math.PI * hour) / 24),
    Math.min(1, obs.solarGeneration / Math.max(1, solarCapacity)),
    Math.min(1, obs.demand / Math.max(1, solarCapacity)),
    obs.batterySocPercent / 100,
    obs.gridPrice / 0.28,
    clamp(obs.localSurplus / Math.max(1, solarCapacity)),
    Math.min(1, obs.clusterRenewableAvailable / Math.max(1, avgCapacity * obs.neighborIds.length + solarCapacity)),
    Math.min(1, obs.clusterTotalDemand / Math.max(1, avgCapacity * obs.neighborIds.length + solarCapacity)),
    clamp(
      (obs.neighborSurplus.reduce((s, v) => s + v, 0) / Math.max(1, obs.neighborSurplus.length)) /
        Math.max(1, avgCapacity)
    ),
    Math.min(1, Math.max(0, obs.localSurplus) / 15),
  ];
}

/**
 * The champion rule-based action in the notebook's raw action space — mirrors
 * baseline_cluster_actions in the training code. The residual correction is
 * added to THIS, then the notebook's env semantics are applied.
 */
function championRawAction(obs: AgentObservation): number[] {
  const raw = [0, 0, 0];
  const surplus = obs.localSurplus;
  const canCharge = obs.batterySocPercent < 100;
  const canDischarge = obs.batterySocPercent > 20;
  if (surplus > 0.1) {
    if (canCharge) raw[0] = Math.min(surplus, 10) / MAX_BATT_POWER;
    else raw[1] = 4.0;
  } else if (surplus < -0.1) {
    if (canDischarge) raw[0] = -Math.min(-surplus, 10) / MAX_BATT_POWER;
  }
  return raw;
}

/**
 * Map the model's correction output to a concrete agent action, mirroring the
 * notebook's residual semantics exactly:
 *   final raw action = champion move + RESIDUAL * tanh(correction)
 *   then a0 -> battery kW via tanh, a1/a2 -> preferences via sigmoid.
 */
export function mapModelAction(
  raw: number[],
  obs: AgentObservation,
  context: PolicyContext,
  _building: BuildingState
): AgentAction {
  const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));
  const champ = championRawAction(obs);
  const a0 = champ[0] + RESIDUAL_BATT * Math.tanh(raw[0] ?? 0);
  const a1 = champ[1] + RESIDUAL_PREF * Math.tanh(raw[1] ?? 0);
  const a2 = champ[2] + RESIDUAL_PREF * Math.tanh(raw[2] ?? 0);
  return finalActionFromRaw(a0, a1, a2, obs, context);
}

/**
 * Map a FINAL raw action (base + residual already composed) to a concrete agent
 * action: a0 -> battery kW via tanh, a1/a2 -> preferences via sigmoid. Shared by
 * the v2 and v3 model pathways.
 */
export function finalActionFromRaw(
  a0: number,
  a1: number,
  a2: number,
  obs: AgentObservation,
  context: PolicyContext
): AgentAction {
  const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));
  const batteryRate = Math.tanh(a0) * MAX_BATT_POWER;
  const exportPref = sigmoid(a1);
  const sharePref = sigmoid(a2);

  const surplus = obs.localSurplus;
  const canCharge = obs.batterySocPercent < 100;
  const canDischarge = obs.batterySocPercent > 20;

  // Sharing: target the neighbor with the largest deficit
  let shareTargetId: string | null = null;
  let shareAmount = 0;
  if (surplus > 0.1 && sharePref > 0.2 && context.config.energySharingLimit > 0) {
    let worst: { id: string; deficit: number } | null = null;
    for (let i = 0; i < obs.neighborIds.length; i++) {
      const deficit = -obs.neighborSurplus[i];
      if (deficit > 0.1 && (!worst || deficit > worst.deficit)) {
        worst = { id: obs.neighborIds[i], deficit };
      }
    }
    if (worst) {
      shareTargetId = worst.id;
      shareAmount = Math.min(surplus, worst.deficit, context.config.energySharingLimit) * sharePref;
    }
  }

  const charging = batteryRate > 0.05 && canCharge;
  const discharging = batteryRate < -0.05 && canDischarge;
  // Export may run alongside charging — the training environment exports the
  // post-charge surplus in the same step (grid_export caps at surplus_after).
  const exportRate = surplus > 0.1 && exportPref > 0.3 ? surplus * exportPref : 0;

  let type: AgentAction['type'] = 'use_solar';
  if (shareAmount > 0.1) type = 'share_energy';
  else if (charging) type = 'charge_battery';
  else if (discharging) type = 'discharge_battery';
  else if (exportRate > 0.1) type = 'export_grid';
  else if (surplus < -0.1) type = 'import_grid';

  const description = `Champion rules + learned correction: ${type.replace(/_/g, ' ')} (bat ${batteryRate >= 0 ? '+' : ''}${batteryRate.toFixed(1)} kW, share ${shareAmount.toFixed(1)} kW, export ${exportRate.toFixed(1)} kW)`;

  return {
    type,
    batteryChargeRate: discharging ? batteryRate : charging ? batteryRate : 0,
    gridImportRate: 0,
    gridExportRate: exportRate,
    shareTargetId,
    shareAmount,
    description,
  };
}

export function buildingSolarCapacity(config: BuildingConfig): number {
  return Math.max(1, config.solarCapacity);
}
