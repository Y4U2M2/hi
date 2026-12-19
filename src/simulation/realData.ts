import rawDemand from './data/demand-profiles.json';
import rawSolar from './data/solar-profiles.json';

/**
 * Real-world data profiles used by the simulation.
 *
 * Demand: UCI ElectricityLoadDiagrams20112014 (Trindade, 2015), 370 clients,
 * 15-minute kW readings 2011-2014, averaged into weekday/weekend 24h curves.
 * https://doi.org/10.24432/C58C86
 *
 * Solar: Open-Meteo ERA5 archive, hourly global horizontal irradiance (W/m²)
 * for a full year, averaged into typical-day and month-by-month curves.
 * https://doi.org/10.24432/C58C86 does not apply here — ERA5 is ECMWF data
 * redistributed via Open-Meteo under CC BY 4.0.
 */

export interface DemandProfileSource {
  client: string;
  matchScore: number;
  weekday: number[]; // kW, 24 values
  weekend: number[]; // kW, 24 values
  weekendPeak: number;
}

export interface DemandProfilesFile {
  source: string;
  citation: string;
  license: string;
  granularity: string;
  coverage: string;
  generatedAt: string;
  profiles: Record<string, DemandProfileSource>;
}

export interface SolarLocationProfile {
  label: string;
  latitude: number;
  longitude: number;
  year: number;
  typicalDay: number[]; // W/m², 24 values
  monthlyByHour: number[][]; // 12 x 24
}

export interface SolarProfilesFile {
  source: string;
  license: string;
  generatedAt: string;
  locations: Record<string, SolarLocationProfile>;
}

const demandFile = rawDemand as unknown as DemandProfilesFile;
const solarFile = rawSolar as unknown as SolarProfilesFile;

export const DEMAND_DATA = demandFile;
export const SOLAR_DATA = solarFile;

/** Nearest real ERA5 location for a coordinate (simple great-circle distance). */
export function nearestSolarLocation(lat: number, lon: number): SolarLocationProfile {
  const entries = Object.values(solarFile.locations);
  let best = entries[0];
  let bestDist = Infinity;
  for (const loc of entries) {
    const dLat = loc.latitude - lat;
    const dLon = loc.longitude - lon;
    const dist = dLat * dLat + dLon * dLon;
    if (dist < bestDist) { bestDist = dist; best = loc; }
  }
  return best;
}

/** Typical irradiance (W/m²) for hour-of-day and month-of-year at the location. */
export function typicalIrradiance(loc: SolarLocationProfile, hour: number, month: number): number {
  const h0 = Math.floor(hour) % 24;
  const h1 = (h0 + 1) % 24;
  const frac = hour - Math.floor(hour);
  const m = Math.max(0, Math.min(11, month));
  const row = loc.monthlyByHour[m];
  const v0 = row[h0] ?? 0;
  const v1 = row[h1] ?? 0;
  return v0 * (1 - frac) + v1 * frac;
}

/** Provenance labels shown in the UI and stamped into saved runs. */
export const DATA_PROVENANCE = {
  demand: {
    key: 'uci-eld-2011-2014',
    label: 'Real data · UCI 2011–2014',
    citation: demandFile.citation,
  },
  solar: {
    key: 'era5-irradiance',
    label: 'Real data · ERA5 irradiance',
    citation: 'Hersbach et al. (2023), ERA5 — ECMWF, via Open-Meteo (CC BY 4.0)',
  },
  builtin: {
    key: 'builtin-model',
    label: 'Built-in model',
    citation: '',
  },
} as const;

export type DataSourceKey = (typeof DATA_PROVENANCE)[keyof typeof DATA_PROVENANCE]['key'];
