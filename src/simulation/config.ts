import type { BuildingConfig, BuildingType, SimulationConfig, DemandSchedule, DemandPresetName } from '@/types';
import { DEMAND_DATA, SOLAR_DATA, nearestSolarLocation, typicalIrradiance } from './realData';

export const BUILDING_TYPES: BuildingType[] = ['Commercial Office', 'Academic Building', 'Library', 'Residential/Hostel', 'Research Laboratory', 'Data Center', 'Gymnasium', 'Cafeteria', 'Workshop', 'Parking Garage', 'Mixed Use'];

export const BUILDING_DEFAULTS: Record<BuildingType, { name: string; solarCapacity: number; batteryCapacity: number }> = {
  'Commercial Office': { name: 'Office', solarCapacity: 30, batteryCapacity: 60 },
  'Academic Building': { name: 'Academic', solarCapacity: 25, batteryCapacity: 50 },
  Library: { name: 'Library', solarCapacity: 20, batteryCapacity: 40 },
  'Residential/Hostel': { name: 'Hostel', solarCapacity: 35, batteryCapacity: 70 },
  'Research Laboratory': { name: 'Laboratory', solarCapacity: 30, batteryCapacity: 60 },
  'Data Center': { name: 'Data Center', solarCapacity: 80, batteryCapacity: 160 },
  Gymnasium: { name: 'Gymnasium', solarCapacity: 40, batteryCapacity: 80 },
  Cafeteria: { name: 'Cafeteria', solarCapacity: 25, batteryCapacity: 45 },
  Workshop: { name: 'Workshop', solarCapacity: 35, batteryCapacity: 70 },
  'Parking Garage': { name: 'Parking Garage', solarCapacity: 50, batteryCapacity: 90 },
  'Mixed Use': { name: 'Mixed Use', solarCapacity: 45, batteryCapacity: 90 },
};

export const DEFAULT_BUILDINGS: BuildingConfig[] = [
  { id: 'BLD-01', name: 'Office', type: 'Commercial Office', solarCapacity: 30, batteryCapacity: 60, agentLabel: 'Agent A' },
  { id: 'BLD-02', name: 'Academic', type: 'Academic Building', solarCapacity: 25, batteryCapacity: 50, agentLabel: 'Agent B' },
  { id: 'BLD-03', name: 'Library', type: 'Library', solarCapacity: 20, batteryCapacity: 40, agentLabel: 'Agent C' },
  { id: 'BLD-04', name: 'Hostel', type: 'Residential/Hostel', solarCapacity: 35, batteryCapacity: 70, agentLabel: 'Agent D' },
  { id: 'BLD-05', name: 'Laboratory', type: 'Research Laboratory', solarCapacity: 30, batteryCapacity: 60, agentLabel: 'Agent E' },
];

export const DEFAULT_CONFIG: SimulationConfig = {
  numBuildings: 5,
  buildings: DEFAULT_BUILDINGS,
  batteryEfficiency: 0.92,
  batteryMinSocPercent: 20,
  batteryMaxSocPercent: 100,
  gridPriceOffPeak: 0.08,
  gridPriceNormal: 0.12,
  gridPricePeak: 0.28,
  peakHoursStart: 17,
  peakHoursEnd: 21,
  offPeakHoursStart: 0,
  offPeakHoursEnd: 6,
  energySharingLimit: 15,
  solarVariability: 0.15,
  demandVariability: 0.1,
  gridEmissionFactor: 0.42, // kg CO2 per kWh (approx grid average)
  rewardWeights: {
    solarUtilization: 1.0,
    energySharing: 0.8,
    gridImportCost: 1.2,
    solarCurtailment: 0.6,
    batteryDegradation: 0.1,
    peakDemand: 0.5,
    unmetDemand: 2.0,
  },
  timeStepMinutes: 15,
  gridImportLimit: 20,
  mode: 'marl',
  enableWeekendSimulation: false,
};

export const BUILDING_ICONS: Record<string, string> = {
  'BLD-01': 'Building2',
  'BLD-02': 'GraduationCap',
  'BLD-03': 'BookOpen',
  'BLD-04': 'Home',
  'BLD-05': 'FlaskConical',
};

/**
 * Solar irradiance curve: models a bell-shaped daily solar profile
 * Returns 0-1 factor based on hour of day
 */
export function solarIrradianceFactor(hour: number): number {
  if (hour < 6 || hour > 18.5) return 0;
  const peakHour = 12.5;
  const width = 6.5;
  const x = (hour - peakHour) / width;
  // Gaussian-like curve
  const factor = Math.exp(-2.5 * x * x);
  return Math.max(0, Math.min(1, factor));
}

/** Normalize an irradiance series to a 0-1 factor against its own daily peak. */
export function irradianceToFactor(wm2: number, dayPeakWm2: number): number {
  if (wm2 <= 0 || dayPeakWm2 <= 0) return 0;
  return Math.max(0, Math.min(1, wm2 / dayPeakWm2));
}

// Cloud cover model: deterministic per day seed, smooth over the day.
// The engine, the MPC forecaster and the weather UI all use this same
// function so forecasts and the weather page always match the simulation.
export function cloudCoverAt(hour: number, daySeed: number, variability: number): number {
  const slow = Math.sin(daySeed * 2.7 + hour * 0.21);
  const fast = Math.sin(hour * 0.9 + daySeed * 1.3);
  const base = 0.25 + slow * (0.15 + variability * 0.6) + fast * variability * 0.25;
  return Math.max(0, Math.min(1, base));
}

// Solar multiplier from cloud cover (matches solarImpact in getWeatherFromCloudCover)
export function solarMultiplierFromCloud(cloudCover: number): number {
  return 1 - cloudCover * 0.7;
}

// Demand profile generators per building type
export function demandProfile(
  buildingType: string,
  hour: number,
  variability: number,
  seed: number
): number {
  // Returns base demand in kW (before capacity scaling)
  let base = 0;

  switch (buildingType) {
    case 'Commercial Office': {
      // Low at night, high during working hours 8-18
      if (hour < 6 || hour > 20) base = 3;
      else if (hour >= 8 && hour <= 18) base = 12 + Math.sin((hour - 8) * 0.5) * 3;
      else base = 5;
      break;
    }
    case 'Academic Building': {
      // High during classes 8-17, lower at night
      if (hour < 7 || hour > 21) base = 2;
      else if (hour >= 8 && hour <= 17) base = 10 + Math.sin((hour - 8) * 0.6) * 4;
      else base = 4;
      break;
    }
    case 'Library': {
      // Moderate daytime, some evening
      if (hour < 7) base = 2;
      else if (hour >= 8 && hour <= 22) {
        base = 6 + Math.sin((hour - 8) * 0.4) * 2;
        if (hour >= 18) base += 2; // evening study
      } else base = 3;
      break;
    }
    case 'Residential/Hostel': {
      // Morning peak 6-9, lower daytime, large evening peak 18-23
      if (hour >= 6 && hour <= 9) base = 11 + Math.sin((hour - 6) * 1.0) * 2;
      else if (hour >= 10 && hour <= 16) base = 5;
      else if (hour >= 18 && hour <= 23) base = 13 + Math.sin((hour - 18) * 0.7) * 3;
      else base = 4;
      break;
    }
    case 'Research Laboratory': {
      if (hour < 7 || hour > 20) base = 4;
      else base = 9 + Math.sin((hour - 7) * 0.5) * 3 + Math.cos(hour * 1.7) * 1.5;
      break;
    }
    case 'Data Center': base = 22 + Math.sin(hour * 0.4) * 2; break;
    case 'Gymnasium': base = hour >= 6 && hour <= 22 ? 14 + Math.sin(hour * 0.6) * 4 : 3; break;
    case 'Cafeteria': base = hour >= 7 && hour <= 20 ? 11 + Math.sin(hour * 0.8) * 3 : 2; break;
    case 'Workshop': base = hour >= 8 && hour <= 18 ? 15 + Math.sin(hour * 0.5) * 3 : 3; break;
    case 'Parking Garage': base = hour >= 7 && hour <= 21 ? 8 + Math.sin(hour * 0.4) * 2 : 2; break;
    case 'Mixed Use': base = hour >= 7 && hour <= 22 ? 13 + Math.sin(hour * 0.35) * 3 : 5; break;
    default:
      base = 6;
  }

  // Add small realistic random variation
  const noise = Math.sin(seed * 11.3 + hour * 2.1) * variability;
  base = base * (1 + noise);

  return Math.max(1, base);
}

export function getPriceTier(
  hour: number,
  config: SimulationConfig
): 'off-peak' | 'normal' | 'peak' {
  if (hour >= config.offPeakHoursStart && hour < config.offPeakHoursEnd) return 'off-peak';
  if (hour >= config.peakHoursStart && hour < config.peakHoursEnd) return 'peak';
  return 'normal';
}

// ===== Real-data demand helpers (UCI profiles) =====

export interface RealCurve {
  curve: number[];
  peakKw: number;
  client: string;
}

const realCurveCache = new Map<string, RealCurve | null>();

/** Raw real UCI 24h curve for a building type. Null when the type has no profile. */
export function realDemandCurve(type: string, day: 'weekday' | 'weekend'): RealCurve | null {
  const key = `${type}|${day}`;
  if (realCurveCache.has(key)) return realCurveCache.get(key)!;
  const p = DEMAND_DATA.profiles[type];
  let result: RealCurve | null = null;
  if (p) {
    const curve = day === 'weekend' ? p.weekend : p.weekday;
    const peakKw = Math.max(...curve, 1e-9);
    if (peakKw > 1) result = { curve, peakKw, client: p.client };
  }
  realCurveCache.set(key, result);
  return result;
}

/** Peak base kW the synthetic demandProfile produces for a type at hour granularity. */
const typePeakCache = new Map<string, number>();

export function typePeak(type: string): number {
  if (typePeakCache.has(type)) return typePeakCache.get(type)!;
  let peak = 0;
  for (let h = 0; h < 24; h++) {
    const v = demandProfile(type, h, 0, 42);
    if (v > peak) peak = v;
  }
  typePeakCache.set(type, peak);
  return peak;
}

/** Linear interpolation across a 24-value hourly curve at fractional hours. */
export function interp24(curve: number[], hour: number): number {
  const h0 = Math.floor(hour) % 24;
  const h1 = (h0 + 1) % 24;
  const frac = hour - Math.floor(hour);
  return (curve[h0] ?? 0) * (1 - frac) + (curve[h1] ?? 0) * frac;
}

// ===== Real-data solar helpers (ERA5 typical irradiance) =====

/** Clear-sky normalization peak (W/m²) for the location's typical day. */
export function typicalDayPeak(loc: ReturnType<typeof nearestSolarLocation>): number {
  return Math.max(...loc.typicalDay, 1e-9);
}

/**
 * Real-profile irradiance factor (0-1) for a fractional hour and month,
 * from the ERA5 typical-year curve at the nearest known location.
 * Falls back to null when no solar profile data exists.
 */
export function realIrradianceFactor(
  hour: number,
  month: number,
  lat: number,
  lon: number,
  useTypicalDay = false
): number | null {
  if (!SOLAR_DATA?.locations) return null;
  const loc = nearestSolarLocation(lat, lon);
  if (!loc) return null;
  const wm2 = useTypicalDay
    ? interp24(loc.typicalDay, hour)
    : typicalIrradiance(loc, hour, month);
  return irradianceToFactor(wm2, typicalDayPeak(loc));
}

export function getGridPrice(hour: number, config: SimulationConfig): number {
  const tier = getPriceTier(hour, config);
  switch (tier) {
    case 'off-peak': return config.gridPriceOffPeak;
    case 'peak': return config.gridPricePeak;
    default: return config.gridPriceNormal;
  }
}

// ===== Per-building customization helpers =====

/** Default max battery charge/discharge power in kW, used when a building has no override. */
export const MAX_BATTERY_POWER = 20;

/** Generate a 24-hour demand schedule from the type-based demandProfile function. */
export function generateDefaultSchedule(
  buildingType: BuildingType,
  variability: number = 0.1,
  seed: number = 42
): DemandSchedule {
  const schedule: number[] = [];
  for (let h = 0; h < 24; h++) {
    schedule.push(parseFloat(demandProfile(buildingType, h, variability, seed).toFixed(2)));
  }
  return schedule;
}

/** Demand schedule presets for the editor. Each returns a 24-value kW schedule. */
export const DEMAND_PRESETS: Record<DemandPresetName, { label: string; description: string; generate: (base: DemandSchedule) => DemandSchedule }> = {
  standard_weekday: {
    label: 'Standard Weekday',
    description: 'Default type-based demand pattern for a normal working day',
    generate: (base) => [...base],
  },
  weekend_reduced: {
    label: 'Weekend Reduced',
    description: 'Lowered daytime demand, shifted morning and evening peaks',
    generate: (base) => base.map((v, h) => {
      // Nighttime stays similar, daytime reduced ~40%, evening slightly up
      if (h >= 8 && h <= 18) return parseFloat((v * 0.55).toFixed(2));
      if (h >= 19 && h <= 22) return parseFloat((v * 1.15).toFixed(2));
      return parseFloat(v.toFixed(2));
    }),
  },
  night_shift: {
    label: 'Night Shift',
    description: 'High overnight demand, reduced daytime usage',
    generate: (base) => base.map((v, h) => {
      if (h >= 22 || h <= 5) return parseFloat((v * 1.8 + 4).toFixed(2));
      if (h >= 9 && h <= 17) return parseFloat((v * 0.35).toFixed(2));
      return parseFloat(v.toFixed(2));
    }),
  },
  summer_cooling: {
    label: 'Summer Cooling',
    description: 'High midday and afternoon demand from air conditioning',
    generate: (base) => base.map((v, h) => {
      if (h >= 10 && h <= 20) return parseFloat((v * 1.5 + 5).toFixed(2));
      if (h >= 6 && h <= 9) return parseFloat((v * 1.2).toFixed(2));
      return parseFloat((v * 0.85).toFixed(2));
    }),
  },
  winter_heating: {
    label: 'Winter Heating',
    description: 'High morning and evening demand from heating loads',
    generate: (base) => base.map((v, h) => {
      if ((h >= 5 && h <= 10) || (h >= 17 && h <= 23)) return parseFloat((v * 1.6 + 3).toFixed(2));
      if (h >= 11 && h <= 16) return parseFloat((v * 0.9).toFixed(2));
      return parseFloat((v * 1.1).toFixed(2));
    }),
  },
};

/** Check if a simulated day is a weekend (day 6 or 7 of the week, 1-indexed). */
export function isWeekendDay(dayCount: number): boolean {
  // dayCount starts at 1; map to a 7-day week where day 6 = Saturday, 7 = Sunday
  const dayOfWeek = ((dayCount - 1) % 7) + 1;
  return dayOfWeek === 6 || dayOfWeek === 7;
}

/**
 * Compute demand for a building at a given hour. The per-building demandSource
 * selects the curve:
 * 1. 'real' (default) — real UCI profile for the building type, scaled to the
 *    type's configured peak
 * 2. 'builtin' — the built-in mathematical type curve
 * 3. 'custom' — the edited 24-hour schedule (weekday/weekend depending on day)
 * Falls back down the chain when a curve is unavailable. Applies intensity
 * multiplier and variability noise on top.
 */
export function buildingDemand(
  config: BuildingConfig,
  hour: number,
  variability: number,
  seed: number,
  isWeekend: boolean
): number {
  const demandCfg = config.demand;
  const source = demandCfg?.demandSource ?? (demandCfg?.customSchedule ? 'custom' : 'real');

  if (source === 'custom') {
    const schedule = isWeekend && demandCfg?.hasWeekendProfile && demandCfg.weekendSchedule
      ? demandCfg.weekendSchedule
      : demandCfg?.customSchedule;
    if (schedule && schedule.length === 24) {
      // Interpolate between hourly points for sub-hourly timesteps
      const h0 = Math.floor(hour) % 24;
      const h1 = (h0 + 1) % 24;
      const frac = hour - Math.floor(hour);
      const base = schedule[h0] * (1 - frac) + schedule[h1] * frac;
      const noise = Math.sin(seed * 11.3 + hour * 2.1) * variability;
      const withNoise = base * (1 + noise);
      const withIntensity = withNoise * (demandCfg?.intensityMultiplier ?? 1);
      return Math.max(0.5, withIntensity);
    }
  }

  if (source === 'real') {
    const real = realDemandCurve(config.type, isWeekend ? 'weekend' : 'weekday');
    if (real) {
      const syntheticPeak = typePeak(config.type);
      const scale = syntheticPeak > 0 ? syntheticPeak / real.peakKw : 1;
      const base = interp24(real.curve, hour) * scale;
      const noise = Math.sin(seed * 11.3 + hour * 2.1) * variability;
      const withIntensity = base * (1 + noise) * (demandCfg?.intensityMultiplier ?? 1);
      return Math.max(0.5, withIntensity);
    }
  }

  // Built-in model (explicit selection or fallback)
  const typeDemand = demandProfile(config.type, hour, variability, seed);
  const withIntensity = typeDemand * (demandCfg?.intensityMultiplier ?? 1);
  return Math.max(0.5, withIntensity);
}

/**
 * Solar irradiance for a specific building, applying orientation shift and degradation.
 * orientationShift moves the peak hour: -2 = east (earlier), +2 = west (later).
 *
 * When `solarLocation` is provided, the irradiance factor comes from the real
 * ERA5 typical-year profile for that location (still 0-1 normalized), keeping
 * sunrise/sunset and seasonal shape grounded in measured data.
 */
export function solarIrradianceForBuilding(
  hour: number,
  orientationShift: number = 0,
  degradationFactor: number = 1,
  solarLocation?: { latitude: number; longitude: number; month: number; typicalDay?: boolean }
): number {
  const real = solarLocation
    ? realIrradianceFactor(hour, solarLocation.month, solarLocation.latitude, solarLocation.longitude, solarLocation.typicalDay)
    : null;
  const base = (h: number) => (real !== null ? real : solarIrradianceFactor(h));
  const shiftedHour = hour - orientationShift;
  // The real curve is only defined at the true hour (no shift applied) — the
  // orientation shift still applies as a multiplier blend toward the edges.
  if (orientationShift === 0) return base(hour) * degradationFactor;
  return base(shiftedHour) * degradationFactor;
}
