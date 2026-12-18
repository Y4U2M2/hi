import type { ScenarioConfig, ScenarioResult, SimulationConfig, SimulationStep } from '@/types';
import { SimulationEngine } from './engine';
import type { MPCSolver } from '@/agents/mpc';

/**
 * What-if scenario simulator.
 * Runs a full 24h simulation with modified parameters and returns
 * baseline vs MARL results so the user can compare outcomes.
 */

export const PRESET_SCENARIOS: ScenarioConfig[] = [
  {
    name: 'Normal Day',
    description: 'Standard operating conditions with typical solar and demand patterns',
    solarMultiplier: 1.0,
    demandMultiplier: 1.0,
    batteryMultiplier: 1.0,
    gridPriceMultiplier: 1.0,
    cloudCover: 0.2,
  },
  {
    name: 'Cloudy Day',
    description: 'Heavy cloud cover reduces solar generation significantly',
    solarMultiplier: 0.72,
    demandMultiplier: 1.0,
    batteryMultiplier: 1.0,
    gridPriceMultiplier: 1.0,
    cloudCover: 0.7,
  },
  {
    name: 'High Demand',
    description: 'Increased energy demand across all buildings',
    solarMultiplier: 1.0,
    demandMultiplier: 1.3,
    batteryMultiplier: 1.0,
    gridPriceMultiplier: 1.0,
    cloudCover: 0.2,
  },
  {
    name: 'Expanded Battery',
    description: '50% larger battery storage capacity for all buildings',
    solarMultiplier: 1.0,
    demandMultiplier: 1.0,
    batteryMultiplier: 1.5,
    gridPriceMultiplier: 1.0,
    cloudCover: 0.2,
  },
  {
    name: 'Price Surge',
    description: '25% increase in grid electricity prices',
    solarMultiplier: 1.0,
    demandMultiplier: 1.0,
    batteryMultiplier: 1.0,
    gridPriceMultiplier: 1.25,
    cloudCover: 0.2,
  },
  {
    name: 'Storm Condition',
    description: 'Severe weather: minimal solar, high demand, elevated prices',
    solarMultiplier: 0.45,
    demandMultiplier: 1.15,
    batteryMultiplier: 1.0,
    gridPriceMultiplier: 1.15,
    cloudCover: 0.9,
  },
  {
    name: 'Ideal Solar',
    description: 'Perfect clear sky with maximum solar generation',
    solarMultiplier: 1.15,
    demandMultiplier: 0.9,
    batteryMultiplier: 1.2,
    gridPriceMultiplier: 1.0,
    cloudCover: 0.0,
  },
];

export function runScenario(
  scenario: ScenarioConfig,
  baseConfig: SimulationConfig,
  mpcSolver: MPCSolver | null
): ScenarioResult {
  // Create modified config — scale capacity and prices while preserving each
  // building's custom demand schedule, solar orientation, and battery tuning.
  const modifiedConfig: SimulationConfig = {
    ...baseConfig,
    buildings: baseConfig.buildings.map((b) => ({
      ...b,
      solarCapacity: b.solarCapacity * scenario.solarMultiplier,
      batteryCapacity: b.batteryCapacity * scenario.batteryMultiplier,
      // Preserve custom demand profile and fold the scenario demand multiplier
      // into the intensityMultiplier so custom schedules scale correctly.
      // For buildings without a custom profile, create a minimal profile so the
      // scenario demandMultiplier still applies to the type-based fallback.
      demand: b.demand ? {
        ...b.demand,
        intensityMultiplier: (b.demand.intensityMultiplier ?? 1) * scenario.demandMultiplier,
      } : {
        intensityMultiplier: scenario.demandMultiplier,
        hasWeekendProfile: false,
      },
      // Solar orientation and degradation carry through unchanged
      solar: b.solar ? { ...b.solar } : undefined,
      // Battery tuning (rate limits, efficiency, initial SOC) carries through
      battery: b.battery ? { ...b.battery } : undefined,
    })),
    gridPriceOffPeak: baseConfig.gridPriceOffPeak * scenario.gridPriceMultiplier,
    gridPriceNormal: baseConfig.gridPriceNormal * scenario.gridPriceMultiplier,
    gridPricePeak: baseConfig.gridPricePeak * scenario.gridPriceMultiplier,
    solarVariability: Math.max(0, baseConfig.solarVariability + scenario.cloudCover * 0.3),
  };

  // Run baseline
  const baselineEngine = new SimulationEngine(modifiedConfig);
  baselineEngine.setMode('baseline');
  baselineEngine.reset(42);
  const baselineHistory: SimulationStep[] = [];
  const totalSteps = Math.floor((24 * 60) / modifiedConfig.timeStepMinutes);
  for (let i = 0; i < totalSteps; i++) {
    baselineHistory.push(baselineEngine.step());
  }
  const baseline = baselineEngine.computeMetricsFromHistory(baselineHistory);

  // Run MARL
  const marlEngine = new SimulationEngine(modifiedConfig);
  marlEngine.setMode('marl');
  marlEngine.reset(42);
  const marlHistory: SimulationStep[] = [];
  for (let i = 0; i < totalSteps; i++) {
    marlHistory.push(marlEngine.step());
  }
  const marl = marlEngine.computeMetricsFromHistory(marlHistory);

  // Run MPC
  const mpcEngine = new SimulationEngine(modifiedConfig);
  mpcEngine.attachMPCSolver(mpcSolver);
  mpcEngine.setMode('mpc');
  mpcEngine.reset(42);
  const mpcHistory: SimulationStep[] = [];
  for (let i = 0; i < totalSteps; i++) {
    mpcHistory.push(mpcEngine.step());
  }
  const mpc = mpcEngine.computeMetricsFromHistory(mpcHistory);

  return {
    config: scenario,
    baseline,
    marl,
    mpc,
    baselineHistory,
    marlHistory,
    mpcHistory,
  };
}

export function runMultipleScenarios(
  scenarios: ScenarioConfig[],
  baseConfig: SimulationConfig,
  mpcSolver: MPCSolver | null
): ScenarioResult[] {
  return scenarios.map((s) => runScenario(s, baseConfig, mpcSolver));
}
