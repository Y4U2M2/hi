// Core domain types for the MARL energy management simulation

export type BuildingType =
  | 'Commercial Office'
  | 'Academic Building'
  | 'Library'
  | 'Residential/Hostel'
  | 'Research Laboratory'
  | 'Data Center'
  | 'Gymnasium'
  | 'Cafeteria'
  | 'Workshop'
  | 'Parking Garage'
  | 'Mixed Use';

export type AgentStatus = 'OPTIMIZING' | 'CHARGING' | 'DISCHARGING' | 'IMPORTING' | 'EXPORTING' | 'SHARING' | 'IDLE' | 'RECEIVING';

export type AgentActionType =
  | 'use_solar'
  | 'charge_battery'
  | 'discharge_battery'
  | 'import_grid'
  | 'export_grid'
  | 'share_energy'
  | 'receive_energy'
  | 'idle';

/** A 24-hour demand schedule — 24 values in kW, one per hour (0-23). */
export type DemandSchedule = number[];

/** Preset names for the demand schedule editor. */
export type DemandPresetName =
  | 'standard_weekday'
  | 'weekend_reduced'
  | 'night_shift'
  | 'summer_cooling'
  | 'winter_heating';

/** Which curve drives a building's demand: real UCI profile (default), built-in math curve, or custom schedule. */
export type DemandSource = 'real' | 'builtin' | 'custom';

export interface BuildingDemandProfile {
  /** Curve selection. Default 'real' (UCI profile for the building type). */
  demandSource?: DemandSource;
  /** Custom 24-hour schedule in kW. Used when demandSource is 'custom'. */
  customSchedule?: DemandSchedule;
  /** Separate weekend schedule. Used when isWeekendSim is enabled and day is a weekend. */
  weekendSchedule?: DemandSchedule;
  /** Multiplier applied on top of the schedule (or type default). 1.0 = no change. */
  intensityMultiplier: number;
  /** Whether this building has distinct weekday/weekend patterns. */
  hasWeekendProfile: boolean;
}

export interface BuildingSolarProfile {
  /** Hours to shift the solar peak: -2 = earlier (east-facing), +2 = later (west-facing). */
  orientationShift: number;
  /** Panel aging factor: 1.0 = new, 0.8 = 20% degraded. */
  degradationFactor: number;
}

export interface BuildingBatteryProfile {
  /** Max charge rate in kW (per-building override). Falls back to MAX_BATTERY_POWER when unset. */
  maxChargeRate?: number;
  /** Max discharge rate in kW. Falls back to MAX_BATTERY_POWER when unset. */
  maxDischargeRate?: number;
  /** Initial SOC as a percentage of capacity (0-100). Falls back to min SOC when unset. */
  initialSocPercent?: number;
  /** Per-building efficiency override (0-1). Falls back to global batteryEfficiency. */
  efficiency?: number;
}

export interface BuildingConfig {
  id: string;
  name: string;
  type: BuildingType;
  solarCapacity: number; // kW
  batteryCapacity: number; // kWh
  agentLabel: string; // Agent A, B, ...
  demand?: BuildingDemandProfile;
  solar?: BuildingSolarProfile;
  battery?: BuildingBatteryProfile;
}

export interface BatteryState {
  soc: number; // kWh stored
  capacity: number; // kWh
  minSoc: number; // kWh
  maxSoc: number; // kWh
  efficiency: number; // 0-1
  chargePower: number; // kW current charge rate
  dischargePower: number; // kW current discharge rate
}

export interface BuildingState {
  id: string;
  name: string;
  type: BuildingType;
  agentLabel: string;
  solarOutput: number; // kW
  demand: number; // kW
  battery: BatteryState;
  gridImport: number; // kW
  gridExport: number; // kW
  energySharedOut: number; // kW
  energySharedIn: number; // kW
  surplus: number; // kW (solar - demand)
  unmetDemand: number; // kW
  solarUtilized: number; // kW
  solarCurtailed: number; // kW
  action: AgentActionType;
  actionDescription: string;
  agentStatus: AgentStatus;
  reward: number;
  cumulativeReward: number;
}

export interface EnergyTransfer {
  fromId: string;
  toId: string;
  amount: number; // kW
  timestep: number;
}

export interface AgentObservation {
  time: number; // 0-24
  solarGeneration: number;
  demand: number;
  batterySoc: number;
  batteryCapacity: number;
  batterySocPercent: number;
  gridPrice: number;
  priceTier: 'off-peak' | 'normal' | 'peak';
  localSurplus: number;
  clusterRenewableAvailable: number;
  clusterTotalDemand: number;
  neighborSurplus: number[]; // other buildings' surplus
  neighborIds: string[];
  previousAction: AgentActionType;
}

export interface AgentAction {
  type: AgentActionType;
  batteryChargeRate: number; // kW (positive = charge, negative = discharge)
  gridImportRate: number; // kW
  gridExportRate: number; // kW
  shareTargetId: string | null;
  shareAmount: number; // kW
  shareTransfers?: { toId: string; amount: number }[];
  description: string;
}

export interface RewardComponents {
  solarUtilization: number;
  energySharing: number;
  gridImportCost: number;
  solarCurtailment: number;
  batteryDegradation: number;
  peakDemand: number;
  unmetDemand: number;
  total: number;
}

export interface SimulationStep {
  timestep: number;
  simTime: number; // hours 0-24
  timestamp: string; // HH:MM
  buildings: BuildingState[];
  transfers: EnergyTransfer[];
  totalSolar: number;
  totalDemand: number;
  totalGridImport: number;
  totalGridExport: number;
  totalEnergyShared: number;
  avgBatterySoc: number;
  solarUtilization: number; // percent
  renewableShare: number; // percent
  gridPrice: number;
  priceTier: 'off-peak' | 'normal' | 'peak';
  clusterReward: number;
  cumulativeGridImport: number;
  cumulativeGridExport: number;
  cumulativeCost: number;
  cumulativeCO2: number;
  cumulativeCO2Avoided: number;
}

export interface SimulationMetrics {
  totalGridImport: number;
  totalGridExport: number;
  totalSolarGenerated: number;
  totalSolarUtilized: number;
  totalSolarCurtailed: number;
  totalEnergyShared: number;
  totalCost: number;
  peakGridDemand: number;
  avgBatterySoc: number;
  renewableShare: number;
  solarUtilization: number;
  totalCO2: number;
  totalReward: number;
  unmetDemand: number;
}

export interface SimulationConfig {
  numBuildings: number;
  buildings: BuildingConfig[];
  batteryEfficiency: number;
  batteryMinSocPercent: number;
  batteryMaxSocPercent: number;
  gridPriceOffPeak: number; // $/kWh
  gridPriceNormal: number;
  gridPricePeak: number;
  peakHoursStart: number; // 17
  peakHoursEnd: number; // 21
  offPeakHoursStart: number; // 0
  offPeakHoursEnd: number; // 6
  energySharingLimit: number; // kW max per transfer
  solarVariability: number; // 0-1 weather factor variance
  demandVariability: number; // 0-1 random noise
  gridEmissionFactor: number; // kg CO2 per kWh
  rewardWeights: {
    solarUtilization: number;
    energySharing: number;
    gridImportCost: number;
    solarCurtailment: number;
    batteryDegradation: number;
    peakDemand: number;
    unmetDemand: number;
  };
  timeStepMinutes: number; // 15 or 60
  gridImportLimit: number; // kW max grid draw per building per step
  mode: 'baseline' | 'marl' | 'mpc';
  enableWeekendSimulation: boolean; // when true, weekend schedules are used on Sat/Sun
}

// ===== Forecasting =====

export interface ForecastPoint {
  hour: number;
  timestamp: string;
  solar: number; // kW predicted
  demand: number; // kW predicted
  price: number; // $/kWh
  priceTier: 'off-peak' | 'normal' | 'peak';
}

export interface BuildingForecast {
  buildingId: string;
  points: ForecastPoint[];
}

// ===== Weather =====

export type WeatherCondition = 'clear' | 'partly_cloudy' | 'cloudy' | 'rain' | 'storm';

export interface WeatherState {
  condition: WeatherCondition;
  cloudCover: number; // 0-1
  temperature: number; // °C
  solarImpact: number; // 0-1 multiplier on solar
  label: string;
}

// ===== Anomaly Detection =====

export type AnomalyType = 'demand_spike' | 'solar_drop' | 'battery_drain' | 'grid_overload';

export interface AnomalyAlert {
  id: string;
  buildingId: string;
  buildingName: string;
  type: AnomalyType;
  severity: 'low' | 'medium' | 'high';
  message: string;
  expectedValue: number;
  actualValue: number;
  timestamp: string;
  hour: number;
}

// ===== What-If Scenarios =====

export interface ScenarioConfig {
  name: string;
  description: string;
  solarMultiplier: number;
  demandMultiplier: number;
  batteryMultiplier: number;
  gridPriceMultiplier: number;
  cloudCover: number;
}

export interface ScenarioResult {
  config: ScenarioConfig;
  baseline: SimulationMetrics;
  marl: SimulationMetrics;
  mpc?: SimulationMetrics;
  baselineHistory: SimulationStep[];
  marlHistory: SimulationStep[];
  mpcHistory?: SimulationStep[];
}

// ===== P2P Energy Marketplace =====

export interface MarketOffer {
  buildingId: string;
  buildingName: string;
  amount: number; // kW available
  price: number; // internal $/kWh
}

export interface MarketBid {
  buildingId: string;
  buildingName: string;
  amount: number; // kW needed
  maxPrice: number; // max willing to pay
}

export interface MarketTrade {
  sellerId: string;
  sellerName: string;
  buyerId: string;
  buyerName: string;
  amount: number; // kW
  price: number; // $/kWh
  totalValue: number; // $
}

export interface MarketState {
  offers: MarketOffer[];
  bids: MarketBid[];
  trades: MarketTrade[];
  internalPrice: number; // settled internal price
  totalTraded: number; // kW
  totalValue: number; // $
}

// ===== Explainable AI =====

export interface DecisionFactor {
  label: string;
  value: string;
  weight: 'positive' | 'negative' | 'neutral';
  description: string;
}

export interface ExplainableDecision {
  buildingId: string;
  buildingName: string;
  agentLabel: string;
  action: string;
  reasoning: string;
  factors: DecisionFactor[];
  confidence: number; // 0-1
}

// ===== Agent Leaderboard =====

export interface AgentScore {
  buildingId: string;
  buildingName: string;
  agentLabel: string;
  totalReward: number;
  solarUtilization: number;
  gridDependence: number;
  energyShared: number;
  batteryEfficiency: number;
  overallScore: number; // 0-100
}

// ===== Predictive Alerts =====

export interface PredictiveAlert {
  id: string;
  type: 'high_demand' | 'solar_surplus' | 'battery_insufficient' | 'peak_grid_risk';
  message: string;
  predictedTime: string;
  hoursAhead: number;
  severity: 'info' | 'warning' | 'critical';
}

// ===== Page IDs (expanded) =====

export type PageId =
  | 'overview'
  | 'live'
  | 'agents'
  | 'energyflow'
  | 'training'
  | 'comparison'
  | 'analytics'
  | 'forecasting'
  | 'weather'
  | 'carbon'
  | 'anomaly'
  | 'whatif'
  | 'marketplace'
  | 'leaderboard'
  | 'settings';

export type PageGroup = 'intelligence' | 'energy' | 'optimization' | 'prediction' | 'command';
