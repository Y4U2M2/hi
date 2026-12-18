import type { ForecastPoint, BuildingForecast } from '@/types';
import { solarIrradianceForBuilding, buildingDemand, getGridPrice, getPriceTier, isWeekendDay } from './config';
import type { SimulationConfig, BuildingConfig } from '@/types';

/**
 * Forecasting module — predicts solar generation and demand for the next N hours.
 * Uses the same physical models as the simulation engine but projects forward.
 * Clearly labeled as simulated forecasting (not a trained ML model).
 */

export function forecastSolar(
  building: BuildingConfig,
  fromHour: number,
  hoursAhead: number,
  config: SimulationConfig,
  cloudCover: number = 0
): number[] {
  const points: number[] = [];
  const orientationShift = building.solar?.orientationShift ?? 0;
  const degradation = building.solar?.degradationFactor ?? 1;
  for (let i = 0; i < hoursAhead; i++) {
    const h = (fromHour + i) % 24;
    const irradiance = solarIrradianceForBuilding(h, orientationShift, degradation);
    const cloudFactor = 1 - cloudCover * 0.7;
    const weather = 0.85 + Math.sin(config.solarVariability + h) * 0.1;
    const solar = Math.min(
      building.solarCapacity * irradiance * cloudFactor * weather,
      building.solarCapacity
    );
    points.push(Math.max(0, solar));
  }
  return points;
}

export function forecastDemand(
  building: BuildingConfig,
  fromHour: number,
  hoursAhead: number,
  config: SimulationConfig,
  demandMultiplier: number = 1,
  dayCount: number = 1
): number[] {
  const points: number[] = [];
  for (let i = 0; i < hoursAhead; i++) {
    const h = (fromHour + i) % 24;
    // If the forecast window crosses midnight, advance the simulated day
    // so weekend detection matches what the live engine would use.
    const dayOffset = Math.floor((fromHour + i) / 24);
    const projectedDay = dayCount + dayOffset;
    const isWeekend = config.enableWeekendSimulation && isWeekendDay(projectedDay);
    const rawDemand = buildingDemand(building, h, config.demandVariability, 42, isWeekend);
    // For custom schedules the intensityMultiplier is already applied inside
    // buildingDemand; apply the scenario demandMultiplier on top.
    const demand = rawDemand * demandMultiplier;
    points.push(Math.max(0.5, demand));
  }
  return points;
}

export function generateForecast(
  buildings: BuildingConfig[],
  fromHour: number,
  hoursAhead: number,
  config: SimulationConfig,
  cloudCover: number = 0,
  demandMultiplier: number = 1,
  dayCount: number = 1
): BuildingForecast[] {
  return buildings.map((b) => {
    const solar = forecastSolar(b, fromHour, hoursAhead, config, cloudCover);
    const demand = forecastDemand(b, fromHour, hoursAhead, config, demandMultiplier, dayCount);
    const points: ForecastPoint[] = solar.map((s, i) => {
      const h = (fromHour + i) % 24;
      return {
        hour: h,
        timestamp: formatHour(h),
        solar: parseFloat(s.toFixed(2)),
        demand: parseFloat(demand[i].toFixed(2)),
        price: getGridPrice(h, config),
        priceTier: getPriceTier(h, config),
      };
    });
    return { buildingId: b.id, points };
  });
}

export function generateClusterForecast(
  buildings: BuildingConfig[],
  fromHour: number,
  hoursAhead: number,
  config: SimulationConfig,
  cloudCover: number = 0,
  demandMultiplier: number = 1,
  dayCount: number = 1
): ForecastPoint[] {
  const forecasts = generateForecast(buildings, fromHour, hoursAhead, config, cloudCover, demandMultiplier, dayCount);
  const points: ForecastPoint[] = [];
  for (let i = 0; i < hoursAhead; i++) {
    const h = (fromHour + i) % 24;
    const totalSolar = forecasts.reduce((s, f) => s + f.points[i].solar, 0);
    const totalDemand = forecasts.reduce((s, f) => s + f.points[i].demand, 0);
    points.push({
      hour: h,
      timestamp: formatHour(h),
      solar: parseFloat(totalSolar.toFixed(2)),
      demand: parseFloat(totalDemand.toFixed(2)),
      price: getGridPrice(h, config),
      priceTier: getPriceTier(h, config),
    });
  }
  return points;
}

// Weather display helpers live in @/simulation/weather — the single source the
// engine, UI weather page, and forecasts all share.

function formatHour(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
