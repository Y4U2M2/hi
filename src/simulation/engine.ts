import type {
  BuildingState,
  BuildingConfig,
  SimulationConfig,
  SimulationStep,
  EnergyTransfer,
  RewardComponents,
  BatteryState,
  AgentAction,
  AgentStatus,
} from '@/types';
import {
  solarIrradianceForBuilding,
  cloudCoverAt,
  solarMultiplierFromCloud,
  buildingDemand,
  isWeekendDay,
  getGridPrice,
  getPriceTier,
  MAX_BATTERY_POWER,
} from './config';
import { baselinePolicy, marlPolicy, buildObservation, type PolicyContext } from '@/agents/policies';
import { type LoadedMarlModel, buildObservationVector, mapModelAction, modelRawAction, finalActionFromRaw } from '@/agents/marlModel';
import { selectActions, type ClusterState } from '@/agents/marlV5';
import { solveMPC, type MPCPlan, type MPCSolver } from '@/agents/mpc';
import { radiationScale } from './realWeather';

export class SimulationEngine {
  config: SimulationConfig;
  buildings: BuildingState[];
  currentStep: number = 0;
  currentHour: number = 0;
  isRunning: boolean = false;
  history: SimulationStep[] = [];
  transfers: EnergyTransfer[] = [];
  seed: number = 42;
  // Demand-noise seed base override (training parity): null = use `seed`.
  // The Colab environment draws demand noise from a fixed base (42) plus the
  // building index, independent of the day/weather seed; the acceptance harness
  // pins this to reproduce the notebook's episodes exactly.
  demandSeedBase: number | null = null;
  dayCount: number = 1;
  // Cloud cover for the current day, sampled once per day so solar,
  // MPC forecasts and the weather page all see the same weather.
  dayCloudCover: number = 0.2;
  cloudOverride: number | null = null;
  // Real-weather integration: anchor maps sim time to absolute epoch hours so
  // the engine samples the fetched Open-Meteo series. Null = simulated weather.
  realAnchorAbsHour: number | null = null;
  private realWeatherProvider: ((absHour: number) => { cloud: number; radiation: number } | null) | null = null;
  // Location used for the real ERA5 typical-irradiance solar curve. Null =
  // built-in bell-curve irradiance. Set by useSimulation when a location is known.
  solarLocation: { latitude: number; longitude: number; month: number; typicalDay?: boolean } | null = null;

  // Stable per-engine day seed so weather stays coherent across resets
  private dayCountSeed(): number {
    return (this.dayCount - 1) * 7;
  }

  // Cumulative metrics
  cumulativeGridImport = 0;
  cumulativeGridExport = 0;
  cumulativeCost = 0;
  cumulativeCO2 = 0;
  cumulativeCO2Avoided = 0;
  cumulativeReward = 0;
  peakGridDemand = 0;
  totalSolarGenerated = 0;
  totalSolarUtilized = 0;
  totalSolarCurtailed = 0;
  totalEnergyShared = 0;
  totalUnmetDemand = 0;

  // For baseline vs MARL comparison, we store separate histories
  baselineHistory: SimulationStep[] = [];
  marlHistory: SimulationStep[] = [];
  baselineMetrics: ReturnType<typeof this.computeMetrics> | null = null;
  marlMetrics: ReturnType<typeof this.computeMetrics> | null = null;
  mpcHistory: SimulationStep[] = [];
  mpcMetrics: ReturnType<typeof this.computeMetrics> | null = null;
  mpcPlan: MPCPlan | null = null;
  mpcSolver: MPCSolver | null = null;
  marlModel: LoadedMarlModel | null = null;
  private v3Cache: { step: number; raw: number[][] } | null = null;

  constructor(config: SimulationConfig) {
    this.config = { ...config };
    this.buildings = this.initBuildings(config.buildings);
  }

  initBuildings(configs: BuildingConfig[]): BuildingState[] {
    return configs.map((c) => {
      const capacity = c.batteryCapacity;
      const minSoc = (capacity * this.config.batteryMinSocPercent) / 100;
      const maxSoc = (capacity * this.config.batteryMaxSocPercent) / 100;
      const initPct = c.battery?.initialSocPercent;
      const initSoc = initPct !== undefined
        ? Math.min(maxSoc, Math.max(minSoc, (capacity * initPct) / 100))
        : minSoc;
      const battery: BatteryState = {
        soc: initSoc,
        capacity,
        minSoc,
        maxSoc,
        efficiency: c.battery?.efficiency ?? this.config.batteryEfficiency,
        chargePower: 0,
        dischargePower: 0,
      };
      return {
        id: c.id,
        name: c.name,
        type: c.type,
        agentLabel: c.agentLabel,
        solarOutput: 0,
        demand: 0,
        battery,
        gridImport: 0,
        gridExport: 0,
        energySharedOut: 0,
        energySharedIn: 0,
        surplus: 0,
        unmetDemand: 0,
        solarUtilized: 0,
        solarCurtailed: 0,
        action: 'use_solar',
        actionDescription: 'Idle',
        agentStatus: 'IDLE',
        reward: 0,
        cumulativeReward: 0,
      };
    });
  }

  reset(seed?: number) {
    if (seed !== undefined) this.seed = seed;
    this.dayCloudCover = cloudCoverAt(0, this.seed + this.dayCountSeed(), this.config.solarVariability);
    this.currentStep = 0;
    this.currentHour = 0;
    this.dayCount = 1;
    this.history = [];
    this.transfers = [];
    this.cumulativeGridImport = 0;
    this.cumulativeGridExport = 0;
    this.cumulativeCost = 0;
    this.cumulativeCO2 = 0;
    this.cumulativeCO2Avoided = 0;
    this.cumulativeReward = 0;
    this.peakGridDemand = 0;
    this.totalSolarGenerated = 0;
    this.totalSolarUtilized = 0;
    this.totalSolarCurtailed = 0;
    this.totalEnergyShared = 0;
    this.totalUnmetDemand = 0;
    this.mpcPlan = null;
    this.buildings = this.initBuildings(this.config.buildings);
  }

  attachRealWeather(provider: ((absHour: number) => { cloud: number; radiation: number } | null) | null) {
    this.realWeatherProvider = provider;
  }

  /** Absolute epoch hour for the simulation's current moment (real-weather series lookup). */
  currentAbsHour(): number {
    const anchor = this.realAnchorAbsHour ?? Date.now() / 3600000;
    return anchor + this.currentHour + (this.dayCount - 1) * 24;
  }

  private realHourNow(): { cloud: number; radiation: number } | null {
    return this.realWeatherProvider ? this.realWeatherProvider(this.currentAbsHour()) : null;
  }

  effectiveCloudCover(): number {
    if (this.cloudOverride !== null) return this.cloudOverride;
    const real = this.realHourNow();
    if (real) return real.cloud;
    return this.dayCloudCover;
  }

  setCloudOverride(value: number | null) {
    this.cloudOverride = value;
  }

  setMode(mode: 'baseline' | 'marl' | 'mpc') {
    this.config.mode = mode;
    if (mode === 'mpc') this.mpcPlan = null;
  }

  attachMPCSolver(solver: MPCSolver | null) {
    this.mpcSolver = solver;
  }

  attachMarlModel(model: LoadedMarlModel | null) {
    this.marlModel = model;
  }

  planMPC(horizonHours: number = 12): MPCPlan | null {
    if (!this.mpcSolver) return null;
    return solveMPC(
      this.mpcSolver,
      this.buildings,
      this.config.buildings,
      this.config,
      this.currentHour,
      this.effectiveCloudCover(),
      horizonHours,
      this.seed + this.dayCount,
      this.dayCount
    );
  }

  updateConfig(partial: Partial<SimulationConfig>) {
    this.config = { ...this.config, ...partial };
    // Rebuild building battery constraints if needed
    for (const b of this.buildings) {
      const bConfig = this.config.buildings.find((c) => c.id === b.id);
      b.battery.minSoc = (b.battery.capacity * this.config.batteryMinSocPercent) / 100;
      b.battery.maxSoc = (b.battery.capacity * this.config.batteryMaxSocPercent) / 100;
      b.battery.soc = Math.min(b.battery.maxSoc, Math.max(b.battery.minSoc, b.battery.soc));
      b.battery.efficiency = bConfig?.battery?.efficiency ?? this.config.batteryEfficiency;
    }
  }

  /**
   * Advance the simulation by one timestep.
   */
  step(): SimulationStep {
    const dtHours = this.config.timeStepMinutes / 60;
    const hour = this.currentHour;

    // 1. Generate solar power for each building, driven by the day's cloud cover
    //    Applies per-building orientation shift and degradation factor.
    //    With real weather active, measured cloud cover drives the multiplier and
    //    measured shortwave radiation scales the clear-sky curve.
    const real = this.realHourNow();
    const cloudCover = this.cloudOverride ?? (real ? real.cloud : this.dayCloudCover);
    const radiationFactor = real ? radiationScale(real.radiation) : 1;
    for (const b of this.buildings) {
      const bConfig = this.config.buildings.find((c) => c.id === b.id)!;
      const orientationShift = bConfig.solar?.orientationShift ?? 0;
      const degradation = bConfig.solar?.degradationFactor ?? 1;
      const irradiance = solarIrradianceForBuilding(hour, orientationShift, degradation, this.solarLocation ?? undefined);
      const solarMult = solarMultiplierFromCloud(cloudCover) * radiationFactor;
      b.solarOutput = Math.max(0,
        Math.min(
          bConfig.solarCapacity * irradiance * solarMult,
          bConfig.solarCapacity
        )
      );
    }

    // 2. Generate demand — uses custom demand schedule when set, falls back to type-based
    const weekend = this.config.enableWeekendSimulation && isWeekendDay(this.dayCount);
    const demandSeedBase = this.demandSeedBase ?? this.seed;
    for (const [i, b] of this.buildings.entries()) {
      const bConfig = this.config.buildings.find((c) => c.id === b.id)!;
      // Notebook parity: the training env draws demand noise from 42 + day + the
      // building index. The app's own convention (seed + day + id.charCodeAt(4))
      // is kept for normal runs via demandSeedBase ?? this.seed minus the
      // char-code offset ('1'.charCodeAt(0) = 49 vs the notebook's index 0).
      const noiseSeed = Math.max(0, demandSeedBase + this.dayCount - 49 + i);
      const demand = buildingDemand(bConfig, hour, this.config.demandVariability, noiseSeed, weekend);
      b.demand = Math.max(0.5, demand);
    }

    // 3. Calculate local surplus/deficit
    for (const b of this.buildings) {
      b.surplus = b.solarOutput - b.demand;
    }

    // 4. Get grid price
    const gridPrice = getGridPrice(hour, this.config);
    const priceTier = getPriceTier(hour, this.config);

    // 5. Reset per-step accumulators, then agents observe and select actions
    for (const b of this.buildings) {
      b.gridImport = 0;
      b.gridExport = 0;
      b.energySharedOut = 0;
      b.energySharedIn = 0;
      b.battery.chargePower = 0;
      b.battery.dischargePower = 0;
      b.unmetDemand = 0;
    }

    const context: PolicyContext = {
      buildings: this.buildings,
      config: this.config,
      hour,
    };

    const actions: Map<string, AgentAction> = new Map();

    if (this.config.mode === 'mpc') {
      // MPC: solve the 12-hour optimization once per timestep and execute its first step.
      // Buildings fall back to the baseline rule if no optimal plan is available.
      const plan = this.planMPC();
      this.mpcPlan = plan;
      for (const b of this.buildings) {
        const planStep = plan?.steps.find((s) => s.hour === hour && s.buildingId === b.id);
        if (planStep) {
          actions.set(b.id, planStep.action);
        } else {
          const obs = buildObservation(b, this.buildings, hour, gridPrice, priceTier, this.config);
          actions.set(b.id, baselinePolicy(obs, context));
        }
      }
    } else {
      for (const b of this.buildings) {
        const obs = buildObservation(b, this.buildings, hour, gridPrice, priceTier, this.config);
        let action;
        if (this.config.mode === 'marl') {
          action = this.trainedPolicyAction(b, obs, context);
        } else {
          action = baselinePolicy(obs, context);
        }
        actions.set(b.id, action);
      }
    }

    // 6. Resolve energy sharing FIRST (based on raw surplus/deficit), then apply
    // actions. applyAction consumes the shared amounts instead of wiping them.
    const stepTransfers: EnergyTransfer[] = [];
    if (this.config.mode === 'marl' || this.config.mode === 'mpc') {
      this.resolveEnergySharing(actions, stepTransfers);
    }

    // 7. Apply actions: charge/discharge batteries, grid import/export
    for (const b of this.buildings) {
      const action = actions.get(b.id)!;
      this.applyAction(b, action, dtHours);
      b.action = action.type;
      b.actionDescription = action.description;
      b.agentStatus = this.deriveStatus(action, b);
    }

    // 8. Calculate solar utilization and curtailment (after sharing is resolved)
    // All solar uses: direct demand (after shared-in offsets), charging, sharing out, export
    for (const b of this.buildings) {
      const demandServedLocally = Math.max(0, b.demand - b.energySharedIn - b.gridImport - b.unmetDemand);
      const used = demandServedLocally + b.battery.chargePower + b.energySharedOut + b.gridExport;
      b.solarUtilized = Math.max(0, Math.min(b.solarOutput, used));
      b.solarCurtailed = Math.max(0, b.solarOutput - b.solarUtilized);
    }

    // 9. Calculate rewards
    let clusterReward = 0;
    for (const b of this.buildings) {
      const rc = this.calculateReward(b, gridPrice, priceTier);
      b.reward = rc.total;
      b.cumulativeReward += rc.total;
      clusterReward += rc.total;
    }

    // 10. Update cumulative metrics
    const stepGridImport = this.buildings.reduce((s, b) => s + b.gridImport, 0);
    const stepGridExport = this.buildings.reduce((s, b) => s + b.gridExport, 0);
    const stepSolar = this.buildings.reduce((s, b) => s + b.solarOutput, 0);
    const stepDemand = this.buildings.reduce((s, b) => s + b.demand, 0);
    const stepSolarUtilized = this.buildings.reduce((s, b) => s + b.solarUtilized, 0);
    const stepSolarCurtailed = this.buildings.reduce((s, b) => s + b.solarCurtailed, 0);
    const stepEnergyShared = this.buildings.reduce((s, b) => s + b.energySharedOut, 0);
    const stepUnmet = this.buildings.reduce((s, b) => s + b.unmetDemand, 0);

    this.cumulativeGridImport += stepGridImport * dtHours;
    this.cumulativeGridExport += stepGridExport * dtHours;
    // Cost: imports at buy price, exports credited at a 50% feed-in rate
    this.cumulativeCost += (stepGridImport * gridPrice - stepGridExport * gridPrice * 0.5) * dtHours;
    this.cumulativeCO2 += stepGridImport * this.config.gridEmissionFactor * dtHours;
    this.cumulativeCO2Avoided += stepSolarUtilized * this.config.gridEmissionFactor * dtHours;
    this.cumulativeReward += clusterReward;
    this.peakGridDemand = Math.max(this.peakGridDemand, stepGridImport);
    this.totalSolarGenerated += stepSolar * dtHours;
    this.totalSolarUtilized += stepSolarUtilized * dtHours;
    this.totalSolarCurtailed += stepSolarCurtailed * dtHours;
    this.totalEnergyShared += stepEnergyShared * dtHours;
    this.totalUnmetDemand += stepUnmet * dtHours;

    // 11. Build step record
    const avgSoc = this.buildings.reduce((s, b) => s + b.battery.soc / b.battery.capacity, 0) / this.buildings.length * 100;
    const solarUtilPct = stepSolar > 0 ? (stepSolarUtilized / stepSolar) * 100 : 0;
    // Renewable share: demand served without grid import (solar direct + battery + shared).
    // Shared energy is counted once, on the receiving side.
    const stepGridImportServed = this.buildings.reduce((s, b) => s + b.gridImport, 0);
    const stepUnmetTotal = this.buildings.reduce((s, b) => s + b.unmetDemand, 0);
    const renewableShare = stepDemand > 0
      ? Math.max(0, Math.min(100, ((stepDemand - stepGridImportServed - stepUnmetTotal) / stepDemand) * 100))
      : 0;

    const timestamp = this.formatTime(hour);
    const stepRecord: SimulationStep = {
      timestep: this.currentStep,
      simTime: hour,
      timestamp,
      buildings: this.buildings.map((b) => ({ ...b, battery: { ...b.battery } })),
      transfers: [...stepTransfers],
      totalSolar: stepSolar,
      totalDemand: stepDemand,
      totalGridImport: stepGridImport,
      totalGridExport: stepGridExport,
      totalEnergyShared: stepEnergyShared,
      avgBatterySoc: avgSoc,
      solarUtilization: solarUtilPct,
      renewableShare,
      gridPrice,
      priceTier,
      clusterReward,
      cumulativeGridImport: this.cumulativeGridImport,
      cumulativeGridExport: this.cumulativeGridExport,
      cumulativeCost: this.cumulativeCost,
      cumulativeCO2: this.cumulativeCO2,
      cumulativeCO2Avoided: this.cumulativeCO2Avoided,
    };

    this.history.push(stepRecord);
    // Keep history bounded
    if (this.history.length > 10000) this.history.shift();

    // 12. Advance time
    this.currentStep++;
    this.currentHour += dtHours;
    if (this.currentHour >= 24) {
      this.currentHour -= 24;
      this.dayCount++;
      // Sample a new day's weather so each simulated day has coherent conditions
      this.dayCloudCover = cloudCoverAt(12, this.seed + this.dayCount * 7, this.config.solarVariability);
    }

    return stepRecord;
  }

  /** Use the trained policy for this building's type when available; fall back to the
   *  built-in rule-based policy for types the model does not cover. */
  private trainedPolicyAction(b: BuildingState, obs: ReturnType<typeof buildObservation>, context: PolicyContext) {
    if (!this.marlModel) return marlPolicy(obs, context);
    const bConfig = this.config.buildings.find((c) => c.id === b.id);
    const type = bConfig?.type;
    if (!type || !this.marlModel.policies.has(type)) return marlPolicy(obs, context);
    if (this.marlModel.isV3) return this.v3PolicyAction(b, obs, context);
    const avgCapacity =
      this.config.buildings.reduce((s, c) => s + c.solarCapacity, 0) / this.config.buildings.length;
    const vec = buildObservationVector(obs, bConfig!.solarCapacity, avgCapacity);
    const raw = modelRawAction(this.marlModel, type, vec);
    if (!raw) return marlPolicy(obs, context);
    return mapModelAction(raw, obs, context, b);
  }

  /** v3 pathway: price-aware base rules + learned residual over the whole cluster (marlV5.ts).
   *  selectActions runs for the whole cluster at once; per step it is cached so each
   *  building's call reuses the same pass. */
  private v3PolicyAction(b: BuildingState, obs: ReturnType<typeof buildObservation>, context: PolicyContext) {
    if (!this.v3Cache || this.v3Cache.step !== this.currentStep) {
      const cs = this.clusterState();
      const types = this.buildings.map((x) => {
        const c = this.config.buildings.find((cfg) => cfg.id === x.id);
        return c?.type ?? '';
      });
      const m = this.marlModel!;
      this.v3Cache = {
        step: this.currentStep,
        raw: selectActions(
          {
            residualBatt: m.residualBatt,
            residualPref: m.residualPref,
            baseRules: m.baseRules,
            policies: m.file.policies,
            remainingSolar: m.remainingSolar,
          },
          cs,
          types
        ),
      };
    }
    const idx = this.buildings.indexOf(b);
    const raw = this.v3Cache.raw[idx] ?? [0, 0, 0];
    return finalActionFromRaw(raw[0], raw[1], raw[2], obs, context);
  }

  /** Cluster snapshot for the v5 runtime. SOC is kWh; solar/demand are the live per-step values. */
  private clusterState(): ClusterState {
    const hour = this.currentHour;
    return {
      hour,
      cloud: this.effectiveCloudCover(),
      gridPrice: getGridPrice(hour, this.config),
      buildings: this.buildings.map((b) => {
        const c = this.config.buildings.find((cfg) => cfg.id === b.id);
        return {
          solar: b.solarOutput,
          demand: b.demand,
          soc: b.battery.soc,
          capSolar: Math.max(1, c?.solarCapacity ?? 1),
          capBatt: Math.max(1, b.battery.capacity),
        };
      }),
    };
  }

  private resolveEnergySharing(
    actions: Map<string, AgentAction>,
    transfers: EnergyTransfer[]
  ) {    // Collect all share offers (a sender can offer to several receivers; cap total out).
    // Any action with a share target and amount counts, regardless of primary type —
    // MPC actions combine sharing with charging/discharging in one decision.
    const offers: { fromId: string; toId: string; amount: number }[] = [];
    for (const [id, action] of actions) {
      const transfers = action.shareTransfers?.length
        ? action.shareTransfers
        : action.shareTargetId && action.shareAmount > 0
          ? [{ toId: action.shareTargetId, amount: action.shareAmount }]
          : [];
      for (const transfer of transfers) {
        if (transfer.amount > 0) offers.push({ fromId: id, toId: transfer.toId, amount: transfer.amount });
      }
    }

    // Track how much each sender has already committed this step
    const senderCommitted = new Map<string, number>();

    for (const offer of offers) {
      const sender = this.buildings.find((b) => b.id === offer.fromId);
      const receiver = this.buildings.find((b) => b.id === offer.toId);
      if (!sender || !receiver) continue;

      // Sender's headroom: raw solar surplus not already committed this step
      const senderSurplus = Math.max(0, sender.solarOutput - sender.demand);
      const remainingSender = senderSurplus - (senderCommitted.get(offer.fromId) || 0);
      // Receiver's raw deficit not already covered by an earlier transfer
      const receiverDeficit = Math.max(0, receiver.demand - receiver.solarOutput);
      const deficit = Math.max(0, receiverDeficit - receiver.energySharedIn);

      const actualAmount = Math.min(
        offer.amount,
        remainingSender,
        deficit,
        this.config.energySharingLimit
      );

      if (actualAmount > 0.1) {
        sender.energySharedOut += actualAmount;
        receiver.energySharedIn += actualAmount;
        senderCommitted.set(offer.fromId, (senderCommitted.get(offer.fromId) || 0) + actualAmount);
        transfers.push({
          fromId: offer.fromId,
          toId: offer.toId,
          amount: actualAmount,
          timestep: this.currentStep,
        });
      }
    }
  }

  private applyAction(b: BuildingState, action: AgentAction, dtHours: number) {
    // Sharing (if any) was resolved before this call and is an input here.
    // All math in energy units (kWh per step) to avoid kW/kWh mixing.
    // Clamp the action's battery rate to the per-building configured limits.
    const bConfig = this.config.buildings.find((c) => c.id === b.id);
    const maxCharge = bConfig?.battery?.maxChargeRate ?? MAX_BATTERY_POWER;
    const maxDischarge = bConfig?.battery?.maxDischargeRate ?? MAX_BATTERY_POWER;
    let batteryChargeRate = action.batteryChargeRate;
    if (batteryChargeRate > 0) batteryChargeRate = Math.min(batteryChargeRate, maxCharge);
    else if (batteryChargeRate < 0) batteryChargeRate = Math.max(batteryChargeRate, -maxDischarge);

    const solarEnergy = Math.max(0, b.solarOutput - b.energySharedOut) * dtHours;
    const demandEnergy = Math.max(0, b.demand - b.energySharedIn) * dtHours;
    const residual = solarEnergy - demandEnergy;
    const maxImportEnergy = this.config.gridImportLimit * dtHours;

    if (residual >= 0) {
      let surplusEnergy = residual;

      // Charge battery from surplus: storing S kWh draws S/eff from solar
      if (batteryChargeRate > 0) {
        const space = b.battery.maxSoc - b.battery.soc;
        const desiredStored = Math.min(batteryChargeRate * dtHours, space);
        const stored = Math.min(desiredStored, surplusEnergy * b.battery.efficiency);
        if (stored > 0) {
          b.battery.soc = Math.min(b.battery.maxSoc, b.battery.soc + stored);
          b.battery.chargePower = stored / dtHours;
          surplusEnergy -= stored / b.battery.efficiency;
        }
      }

      // Discharge while in surplus (rare): adds deliverable energy
      if (batteryChargeRate < 0) {
        const desired = Math.abs(batteryChargeRate) * dtHours;
        const available = b.battery.soc - b.battery.minSoc;
        const drawn = Math.min(desired, available);
        if (drawn > 0) {
          b.battery.soc -= drawn;
          b.battery.dischargePower = drawn / dtHours;
          surplusEnergy += drawn * b.battery.efficiency;
        }
      }

      // Export remaining surplus
      const wantsExport = action.gridExportRate > 0 || action.type === 'export_grid';
      if (wantsExport) {
        const desiredExport = action.gridExportRate > 0
          ? action.gridExportRate * dtHours
          : surplusEnergy;
        b.gridExport = Math.max(0, Math.min(desiredExport, surplusEnergy)) / dtHours;
      }
    } else {
      let deficitEnergy = -residual;

      // Discharge battery: drawing D kWh delivers D*eff to the load
      if (batteryChargeRate < 0) {
        const desired = Math.abs(batteryChargeRate) * dtHours;
        const available = b.battery.soc - b.battery.minSoc;
        const drawn = Math.min(desired, available);
        if (drawn > 0) {
          b.battery.soc -= drawn;
          b.battery.dischargePower = drawn / dtHours;
          deficitEnergy -= drawn * b.battery.efficiency;
        }
      } else if (batteryChargeRate > 0) {
        // Pre-charge from grid (MPC off-peak strategy): import covers
        // demand plus the energy drawn to charge
        const space = b.battery.maxSoc - b.battery.soc;
        const desiredStored = Math.min(batteryChargeRate * dtHours, space);
        const importHeadroom = Math.max(0, maxImportEnergy - deficitEnergy);
        const stored = Math.min(desiredStored, importHeadroom * b.battery.efficiency);
        if (stored > 0) {
          b.battery.soc = Math.min(b.battery.maxSoc, b.battery.soc + stored);
          b.battery.chargePower = stored / dtHours;
          deficitEnergy += stored / b.battery.efficiency;
        }
      }

      const importEnergy = Math.min(Math.max(0, deficitEnergy), maxImportEnergy);
      b.gridImport = importEnergy / dtHours;
      b.unmetDemand = Math.max(0, deficitEnergy - importEnergy) / dtHours;
    }
  }

  private deriveStatus(action: AgentAction, b: BuildingState): AgentStatus {
    switch (action.type) {
      case 'charge_battery': return 'CHARGING';
      case 'discharge_battery': return 'DISCHARGING';
      case 'import_grid': return 'IMPORTING';
      case 'export_grid': return 'EXPORTING';
      case 'share_energy': return 'SHARING';
      case 'receive_energy': return 'RECEIVING';
      case 'use_solar': return b.surplus > 0 ? 'OPTIMIZING' : 'IDLE';
      default: return 'IDLE';
    }
  }

  private calculateReward(b: BuildingState, gridPrice: number, priceTier: string): RewardComponents {
    const w = this.config.rewardWeights;
    const dtHours = this.config.timeStepMinutes / 60;

    // Positive: solar utilization
    const solarUtilReward = b.solarUtilized * w.solarUtilization * dtHours;

    // Positive: energy sharing (useful)
    const sharingReward = b.energySharedOut * w.energySharing * dtHours;

    // Negative: grid import cost
    const gridCost = b.gridImport * gridPrice * w.gridImportCost * dtHours;

    // Negative: solar curtailment (wasted)
    const curtailmentPenalty = b.solarCurtailed * w.solarCurtailment * dtHours;

    // Negative: battery degradation (cycling)
    const cycling = (Math.abs(b.battery.chargePower) + Math.abs(b.battery.dischargePower));
    const degradationPenalty = cycling * w.batteryDegradation * dtHours * 0.01;

    // Negative: peak demand (penalize high grid import during peak)
    const peakPenalty = priceTier === 'peak' ? b.gridImport * w.peakDemand * dtHours : 0;

    // Negative: unmet demand
    const unmetPenalty = b.unmetDemand * w.unmetDemand * dtHours;

    const total = solarUtilReward + sharingReward - gridCost - curtailmentPenalty - degradationPenalty - peakPenalty - unmetPenalty;

    return {
      solarUtilization: solarUtilReward,
      energySharing: sharingReward,
      gridImportCost: -gridCost,
      solarCurtailment: -curtailmentPenalty,
      batteryDegradation: -degradationPenalty,
      peakDemand: -peakPenalty,
      unmetDemand: -unmetPenalty,
      total,
    };
  }

  private formatTime(hour: number): string {
    const h = Math.floor(hour);
    const m = Math.round((hour - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  /**
   * Run a full 24-hour simulation and return the history.
   * Used for baseline vs MARL comparison and demo mode.
   */
  runFullDay(mode: 'baseline' | 'marl' | 'mpc'): SimulationStep[] {
    const comparisonConfig: SimulationConfig = {
      ...this.config,
      mode,
      buildings: this.config.buildings.map((building) => ({ ...building })),
    };
    const comparisonEngine = new SimulationEngine(comparisonConfig);
    comparisonEngine.attachMPCSolver(this.mpcSolver);
    comparisonEngine.attachMarlModel(this.marlModel);
    comparisonEngine.reset(this.seed);
    const steps: SimulationStep[] = [];
    const totalSteps = Math.floor(24 * 60 / comparisonConfig.timeStepMinutes);
    for (let i = 0; i < totalSteps; i++) steps.push(comparisonEngine.step());
    return steps;
  }

  /**
   * Run a full 24-hour simulation for both modes and store results.
   */
  runComparison() {
    this.baselineHistory = this.runFullDay('baseline');
    this.baselineMetrics = this.computeMetricsFromHistory(this.baselineHistory);
    this.marlHistory = this.runFullDay('marl');
    this.marlMetrics = this.computeMetricsFromHistory(this.marlHistory);
    this.mpcHistory = this.runFullDay('mpc');
    this.mpcMetrics = this.computeMetricsFromHistory(this.mpcHistory);
  }

  computeMetrics() {
    return this.computeMetricsFromHistory(this.history);
  }

  computeMetricsFromHistory(history: SimulationStep[]) {
    if (history.length === 0) {
      return {
        totalGridImport: 0,
        totalGridExport: 0,
        totalSolarGenerated: 0,
        totalSolarUtilized: 0,
        totalSolarCurtailed: 0,
        totalEnergyShared: 0,
        totalCost: 0,
        peakGridDemand: 0,
        avgBatterySoc: 0,
        renewableShare: 0,
        solarUtilization: 0,
        totalCO2: 0,
        totalReward: 0,
        unmetDemand: 0,
      };
    }

    const dtHours = this.config.timeStepMinutes / 60;
    let totalGridImport = 0, totalGridExport = 0, totalSolarGenerated = 0;
    let totalSolarUtilized = 0, totalSolarCurtailed = 0, totalEnergyShared = 0;
    let totalCost = 0, peakGridDemand = 0, totalCO2 = 0, totalReward = 0, unmetDemand = 0;
    let avgSocSum = 0;

    for (const step of history) {
      totalGridImport += step.totalGridImport * dtHours;
      totalGridExport += step.totalGridExport * dtHours;
      totalSolarGenerated += step.totalSolar * dtHours;
      totalSolarUtilized += step.totalSolar * (step.solarUtilization / 100) * dtHours;
      totalSolarCurtailed += (step.totalSolar - step.totalSolar * (step.solarUtilization / 100)) * dtHours;
      totalEnergyShared += step.totalEnergyShared * dtHours;
      totalCost += (step.totalGridImport - step.totalGridExport * 0.5) * step.gridPrice * dtHours;
      peakGridDemand = Math.max(peakGridDemand, step.totalGridImport);
      totalCO2 += step.totalGridImport * this.config.gridEmissionFactor * dtHours;
      totalReward += step.clusterReward;
      avgSocSum += step.avgBatterySoc;
      for (const b of step.buildings) {
        unmetDemand += b.unmetDemand * dtHours;
      }
    }

    const avgBatterySoc = avgSocSum / history.length;
    const solarUtilization = totalSolarGenerated > 0 ? (totalSolarUtilized / totalSolarGenerated) * 100 : 0;
    const totalDemand = history.reduce((s, step) => s + step.totalDemand * dtHours, 0);
    // Renewable share from actual grid imports (solar + battery + sharing served the rest)
    const renewableShare = totalDemand > 0 ? Math.max(0, Math.min(100, ((totalDemand - totalGridImport - unmetDemand) / totalDemand) * 100)) : 0;

    return {
      totalGridImport,
      totalGridExport,
      totalSolarGenerated,
      totalSolarUtilized,
      totalSolarCurtailed,
      totalEnergyShared,
      totalCost,
      peakGridDemand,
      avgBatterySoc,
      renewableShare,
      solarUtilization,
      totalCO2,
      totalReward,
      unmetDemand,
    };
  }
}
