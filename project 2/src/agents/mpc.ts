import loadHighs, { type LegacyHighs } from 'highs';
import type { BuildingState, BuildingConfig, SimulationConfig, AgentAction, AgentActionType } from '@/types';
import { solarIrradianceForBuilding, solarMultiplierFromCloud, buildingDemand, isWeekendDay, getGridPrice, getPriceTier } from '@/simulation/config';

/**
 * Model Predictive Control (MPC) planner.
 *
 * Every 15 minutes the planner solves a linear program over the next 12 hours for
 * all buildings together: battery charge and discharge, grid buy and sell,
 * curtailment, unmet demand and energy sharing. The objective is the total campus
 * cost over the horizon and every physical limit is a hard constraint. Only the
 * first step of the plan is executed; the next solve starts from the measured state.
 *
 * Forecasts of solar and demand carry a small error that grows with look-ahead time.
 * The current step uses measured values, so only future steps are uncertain.
 */

export type MPCSolver = LegacyHighs;

export function loadMPCSolver(): Promise<MPCSolver> {
  return loadHighs();
}

export interface MPCPlanStep {
  hour: number;
  buildingId: string;
  action: AgentAction;
  plannedGridImport: number;
  plannedGridExport: number;
  plannedBatterySoc: number;
  plannedChargeRate: number;
  plannedSharedOut: number;
  plannedSharedIn: number;
  solarForecast: number;
  demandForecast: number;
  gridPrice: number;
  priceTier: 'off-peak' | 'normal' | 'peak';
  reason: string;
}

export interface MPCPlan {
  steps: MPCPlanStep[];
  horizonHours: number;
  totalProjectedCost: number;
  totalProjectedGridImport: number;
  totalProjectedCO2: number;
  peakGridDemand: number;
  createdAtHour: number;
}

const MAX_BATTERY_POWER = 10; // kW
const CARBON_PRICE = 0.005; // $ per kg CO2, small tie-breaker
const CURTAILMENT_PENALTY = 0.02; // $ per kWh of solar wasted
const UNMET_PENALTY = 1.0; // $ per kWh of demand left unserved
const CYCLING_PENALTY = 0.005; // $ per kWh of battery throughput
const TERMINAL_VALUE_FACTOR = 0.5; // stored energy left at the horizon end is valued at this share of the normal price
const FORECAST_ERROR_START = 0.02;
const FORECAST_ERROR_GROWTH = 0.03;
const SOLVE_TIME_LIMIT_SECONDS = 2;
const EPS = 1e-3;

interface BuildingModel {
  id: string;
  soc0: number;
  minSoc: number;
  maxSoc: number;
  solar: number[]; // kW per step
  demand: number[]; // kW per step
}

interface LinearProgram {
  objective: string[];
  constraints: string[];
  bounds: string[];
}

function solarPower(config: BuildingConfig, hour: number, cloudCover: number): number {
  const orientationShift = config.solar?.orientationShift ?? 0;
  const degradation = config.solar?.degradationFactor ?? 1;
  return Math.max(
    0,
    Math.min(config.solarCapacity * solarIrradianceForBuilding(hour, orientationShift, degradation) * solarMultiplierFromCloud(cloudCover), config.solarCapacity)
  );
}

function forecastError(seed: number, buildingIndex: number, step: number, steps: number, channel: number): number {
  if (step === 0) return 0;
  const growth = steps > 1 ? step / (steps - 1) : 0;
  const amplitude = FORECAST_ERROR_START + FORECAST_ERROR_GROWTH * growth;
  return amplitude * Math.sin(seed * 0.73 + buildingIndex * 1.9 + step * 0.61 + channel * 2.3);
}

function buildModels(
  buildings: BuildingState[],
  configs: BuildingConfig[],
  config: SimulationConfig,
  currentHour: number,
  cloudCover: number,
  steps: number,
  dtHours: number,
  forecastSeed: number,
  dayCount: number
): BuildingModel[] {
  const weekend = config.enableWeekendSimulation && isWeekendDay(dayCount);
  return configs.map((c, index) => {
    const state = buildings.find((bs) => bs.id === c.id)!;
    const solar: number[] = [];
    const demand: number[] = [];
    for (let t = 0; t < steps; t++) {
      const hour = (currentHour + t * dtHours) % 24;
      const solarNow = solarPower(c, hour, cloudCover);
      const demandNow = Math.max(0.5, buildingDemand(c, hour, config.demandVariability, forecastSeed + c.id.charCodeAt(4), weekend));
      solar.push(Math.max(0, solarNow * (1 + forecastError(forecastSeed, index, t, steps, 0))));
      demand.push(Math.max(0.5, demandNow * (1 + forecastError(forecastSeed, index, t, steps, 1))));
    }
    return {
      id: c.id,
      soc0: state.battery.soc,
      minSoc: (c.batteryCapacity * config.batteryMinSocPercent) / 100,
      maxSoc: (c.batteryCapacity * config.batteryMaxSocPercent) / 100,
      solar,
      demand,
    };
  });
}

function term(coefficient: number, name: string): string {
  const sign = coefficient < 0 ? '-' : '+';
  return `${sign} ${Math.abs(coefficient).toFixed(6)} ${name}`;
}

function buildLinearProgram(
  models: BuildingModel[],
  config: SimulationConfig,
  steps: number,
  dtHours: number,
  prices: number[],
): LinearProgram {
  const n = models.length;
  const eff = config.batteryEfficiency;
  const sharingLimit = config.energySharingLimit * dtHours;
  const importLimit = config.gridImportLimit * dtHours;
  const batteryLimit = MAX_BATTERY_POWER * dtHours;
  const terminalValue = TERMINAL_VALUE_FACTOR * config.gridPriceNormal;

  const ch = (i: number, t: number) => `ch_${i}_${t}`;
  const dis = (i: number, t: number) => `dis_${i}_${t}`;
  const soc = (i: number, t: number) => `soc_${i}_${t}`;
  const gImp = (i: number, t: number) => `g_${i}_${t}`;
  const gExp = (i: number, t: number) => `x_${i}_${t}`;
  const unmet = (i: number, t: number) => `u_${i}_${t}`;
  const curt = (i: number, t: number) => `cur_${i}_${t}`;
  const share = (from: number, to: number, t: number) => `s_${from}_${to}_${t}`;

  const objective: string[] = [];
  const constraints: string[] = [];
  const bounds: string[] = [];
  let row = 0;
  const addRow = (terms: string[], op: '=' | '<=', rhs: number) => {
    constraints.push(` r${row++}: ${terms.join(' ')} ${op} ${rhs.toFixed(6)}`);
  };

  for (let t = 0; t < steps; t++) {
    const price = prices[t];
    for (let i = 0; i < n; i++) {
      const m = models[i];
      const solarEnergy = m.solar[t] * dtHours;
      const demandEnergy = m.demand[t] * dtHours;

      objective.push(term(price, gImp(i, t)));
      objective.push(term(-0.5 * price, gExp(i, t)));
      objective.push(term(CURTAILMENT_PENALTY, curt(i, t)));
      objective.push(term(UNMET_PENALTY, unmet(i, t)));
      objective.push(term(CYCLING_PENALTY, ch(i, t)));
      objective.push(term(CYCLING_PENALTY, dis(i, t)));

      bounds.push(` 0 <= ${ch(i, t)} <= ${(batteryLimit / eff).toFixed(6)}`);
      bounds.push(` 0 <= ${dis(i, t)} <= ${batteryLimit.toFixed(6)}`);
      bounds.push(` 0 <= ${gImp(i, t)} <= ${importLimit.toFixed(6)}`);
      bounds.push(` 0 <= ${curt(i, t)} <= ${solarEnergy.toFixed(6)}`);
      bounds.push(` ${m.minSoc.toFixed(6)} <= ${soc(i, t)} <= ${m.maxSoc.toFixed(6)}`);

      if (t === 0) {
        addRow([term(1, soc(i, t)), term(-eff, ch(i, t)), term(1, dis(i, t))], '=', m.soc0);
      } else {
        addRow([term(1, soc(i, t)), term(-1, soc(i, t - 1)), term(-eff, ch(i, t)), term(1, dis(i, t))], '=', 0);
      }

      const outgoing: string[] = [];
      const incoming: string[] = [];
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        outgoing.push(share(i, j, t));
        incoming.push(share(j, i, t));
        bounds.push(` 0 <= ${share(i, j, t)} <= ${sharingLimit.toFixed(6)}`);
      }

      addRow(
        [
          term(1, gImp(i, t)),
          term(1, unmet(i, t)),
          term(eff, dis(i, t)),
          term(-1, curt(i, t)),
          term(-1, ch(i, t)),
          term(-1, gExp(i, t)),
          ...incoming.map((name) => term(1, name)),
          ...outgoing.map((name) => term(-1, name)),
        ],
        '=',
        demandEnergy - solarEnergy
      );

      if (outgoing.length > 0) {
        addRow(outgoing.map((name) => term(1, name)), '<=', Math.max(0, m.solar[t] - m.demand[t]) * dtHours);
        addRow(incoming.map((name) => term(1, name)), '<=', Math.max(0, m.demand[t] - m.solar[t]) * dtHours);
      }
    }
  }

  for (let i = 0; i < n; i++) {
    objective.push(term(-terminalValue, soc(i, steps - 1)));
  }

  return { objective, constraints, bounds };
}

export interface PlanHourPoint {
  hour: number;
  gridImport: number;
  gridExport: number;
  batterySoc: number;
  solar: number;
  demand: number;
  price: number;
}

export function planHourlySeries(plan: MPCPlan): PlanHourPoint[] {
  const byHour = new Map<number, PlanHourPoint>();
  for (const step of plan.steps) {
    const point = byHour.get(step.hour) ?? {
      hour: step.hour,
      gridImport: 0,
      gridExport: 0,
      batterySoc: 0,
      solar: 0,
      demand: 0,
      price: step.gridPrice,
    };
    point.gridImport += step.plannedGridImport;
    point.gridExport += step.plannedGridExport;
    point.batterySoc += step.plannedBatterySoc;
    point.solar += step.solarForecast;
    point.demand += step.demandForecast;
    byHour.set(step.hour, point);
  }
  return [...byHour.values()];
}

function describeStep(
  shareOut: number,
  shareTargetId: string | null,
  batteryRate: number,
  gridImport: number,
  gridExport: number
): { type: AgentActionType; description: string } {
  const parts: string[] = [];
  if (shareOut > EPS) parts.push(`sharing ${shareOut.toFixed(1)} kW with ${shareTargetId}`);
  if (batteryRate > EPS) parts.push(`charging battery at ${batteryRate.toFixed(1)} kW`);
  if (batteryRate < -EPS) parts.push(`discharging battery at ${(-batteryRate).toFixed(1)} kW`);
  if (gridImport > EPS) parts.push(`importing ${gridImport.toFixed(1)} kW from grid`);
  if (gridExport > EPS) parts.push(`exporting ${gridExport.toFixed(1)} kW to grid`);

  const type: AgentActionType =
    shareOut > EPS ? 'share_energy'
      : batteryRate > EPS ? 'charge_battery'
      : batteryRate < -EPS ? 'discharge_battery'
      : gridImport > EPS ? 'import_grid'
      : gridExport > EPS ? 'export_grid'
      : 'use_solar';

  const description = parts.length > 0
    ? parts.join(', ').replace(/^./, (c) => c.toUpperCase())
    : 'Using solar for local demand';
  return { type, description };
}

/**
 * Solve the campus-wide 12-hour plan from the current measured state.
 * Returns null when the solver cannot produce an optimal plan in time.
 */
export function solveMPC(
  solver: MPCSolver,
  buildings: BuildingState[],
  configs: BuildingConfig[],
  config: SimulationConfig,
  currentHour: number,
  cloudCover: number = 0.2,
  horizonHours: number = 12,
  forecastSeed = 42,
  dayCount = 1
): MPCPlan | null {
  const dtHours = config.timeStepMinutes / 60;
  const steps = Math.ceil(horizonHours / dtHours);
  const eff = config.batteryEfficiency;

  const models = buildModels(buildings, configs, config, currentHour, cloudCover, steps, dtHours, forecastSeed, dayCount);
  const prices: number[] = [];
  const tiers: ('off-peak' | 'normal' | 'peak')[] = [];
  for (let t = 0; t < steps; t++) {
    const hour = (currentHour + t * dtHours) % 24;
    prices.push(getGridPrice(hour, config));
    tiers.push(getPriceTier(hour, config));
  }

  const lp = buildLinearProgram(models, config, steps, dtHours, prices);
  const text = [
    'Minimize',
    ` obj: ${lp.objective.join(' ')}`,
    'Subject To',
    ...lp.constraints,
    'Bounds',
    ...lp.bounds,
    'End',
  ].join('\n');

  let result: ReturnType<MPCSolver['solve']>;
  try {
    result = solver.solve(text, { output_flag: false, time_limit: SOLVE_TIME_LIMIT_SECONDS });
  } catch {
    return null;
  }
  if (result.Status !== 'Optimal') return null;

  const value = (name: string) => Math.max(0, result.Columns[name]?.Primal ?? 0);
  const n = models.length;
  const planSteps: MPCPlanStep[] = [];
  let totalProjectedCost = 0;
  let totalProjectedGridImport = 0;
  let totalProjectedCO2 = 0;
  let peakGridDemand = 0;

  for (let t = 0; t < steps; t++) {
    const hour = (currentHour + t * dtHours) % 24;
    let stepGridImportKw = 0;

    for (let i = 0; i < n; i++) {
      const m = models[i];
      const gridImportEnergy = value(`g_${i}_${t}`);
      const gridExportEnergy = value(`x_${i}_${t}`);
      const storedEnergy = eff * value(`ch_${i}_${t}`);
      const drawnEnergy = value(`dis_${i}_${t}`);
      const socEnergy = value(`soc_${i}_${t}`);

      const batteryRate = storedEnergy >= drawnEnergy ? storedEnergy / dtHours : -drawnEnergy / dtHours;
      const gridImportKw = gridImportEnergy / dtHours;
      const gridExportKw = gridExportEnergy / dtHours;
      stepGridImportKw += gridImportKw;

      const shareTransfers: { toId: string; amount: number }[] = [];
      let shareOutKw = 0;
      let shareInKw = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const outKw = value(`s_${i}_${j}_${t}`) / dtHours;
        if (outKw > EPS) {
          shareTransfers.push({ toId: models[j].id, amount: outKw });
          shareOutKw += outKw;
        }
        shareInKw += value(`s_${j}_${i}_${t}`) / dtHours;
      }
      shareTransfers.sort((a, b) => b.amount - a.amount);
      const shareTargetId = shareTransfers[0]?.toId ?? null;

      const { type, description } = describeStep(shareOutKw, shareTargetId, batteryRate, gridImportKw, gridExportKw);
      const action: AgentAction = {
        type,
        batteryChargeRate: Math.abs(batteryRate) > EPS ? batteryRate : 0,
        gridImportRate: gridImportKw,
        gridExportRate: gridExportKw,
        shareTargetId,
        shareAmount: shareOutKw,
        shareTransfers,
        description,
      };

      planSteps.push({
        hour,
        buildingId: m.id,
        action,
        plannedGridImport: gridImportKw,
        plannedGridExport: gridExportKw,
        plannedBatterySoc: socEnergy,
        plannedChargeRate: action.batteryChargeRate,
        plannedSharedOut: shareOutKw,
        plannedSharedIn: shareInKw,
        solarForecast: m.solar[t],
        demandForecast: m.demand[t],
        gridPrice: prices[t],
        priceTier: tiers[t],
        reason: description,
      });

      totalProjectedCost += prices[t] * (gridImportEnergy - 0.5 * gridExportEnergy);
      totalProjectedGridImport += gridImportEnergy;
      totalProjectedCO2 += gridImportEnergy * config.gridEmissionFactor;
    }
    peakGridDemand = Math.max(peakGridDemand, stepGridImportKw);
  }

  return {
    steps: planSteps,
    horizonHours,
    totalProjectedCost,
    totalProjectedGridImport,
    totalProjectedCO2,
    peakGridDemand,
    createdAtHour: currentHour,
  };
}
