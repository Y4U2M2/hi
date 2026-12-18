import { solarMultiplierFromCloud } from './config';
import type { WeatherState, WeatherCondition } from '@/types';

/**
 * Real weather from Open-Meteo (free, no API key).
 *
 * The engine consumes real cloud cover and shortwave radiation through the same
 * solarMultiplierFromCloud(cloud) = 1 - 0.7*cloud semantics the MARL model was
 * trained on, so real weather stays consistent with the trained policy.
 * When real data is unavailable the app falls back to the seeded simulated
 * weather model and the UI labels it "Simulated".
 */

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const CACHE_TTL_MS = 30 * 60 * 1000;

/** Clear-sky radiation reference (W/m²) used to scale the engine's solar curve. */
const RADIATION_NORM = 900;

export interface WeatherLocation {
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export const DEFAULT_LOCATION: WeatherLocation = {
  name: 'Chennai',
  country: 'India',
  admin1: 'Tamil Nadu',
  latitude: 13.0827,
  longitude: 80.2707,
  timezone: 'Asia/Kolkata',
};

const LOCATION_KEY = 'energyhive.weather-location';

export function loadWeatherLocation(): WeatherLocation {
  try {
    const raw = localStorage.getItem(LOCATION_KEY);
    if (!raw) return DEFAULT_LOCATION;
    const parsed = JSON.parse(raw) as WeatherLocation;
    if (
      typeof parsed?.latitude === 'number' &&
      typeof parsed?.longitude === 'number' &&
      typeof parsed?.name === 'string'
    ) {
      return parsed;
    }
  } catch {
    // Fall through to default
  }
  return DEFAULT_LOCATION;
}

export function saveWeatherLocation(loc: WeatherLocation) {
  try {
    localStorage.setItem(LOCATION_KEY, JSON.stringify(loc));
  } catch {
    // Storage unavailable — location just won't persist
  }
}

export interface RealHour {
  absHour: number; // absolute epoch hours (UTC)
  cloud: number; // 0..1
  temperature: number; // °C
  radiation: number; // W/m² (preceding-hour mean)
  condition: WeatherCondition;
  label: string;
}

export interface RealWeatherData {
  location: WeatherLocation;
  utcOffsetSeconds: number;
  fetchedAt: number;
  nowAbsHour: number;
  hours: RealHour[];
}

function wmoToCondition(code: number): { condition: WeatherCondition; label: string } {
  if (code === 0) return { condition: 'clear', label: 'Clear Sky' };
  if (code === 1) return { condition: 'clear', label: 'Mainly Clear' };
  if (code === 2) return { condition: 'partly_cloudy', label: 'Partly Cloudy' };
  if (code === 3) return { condition: 'cloudy', label: 'Overcast' };
  if (code === 45 || code === 48) return { condition: 'cloudy', label: 'Fog' };
  if (code >= 51 && code <= 57) return { condition: 'rain', label: 'Drizzle' };
  if (code >= 61 && code <= 67) return { condition: 'rain', label: 'Rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { condition: 'rain', label: 'Snow' };
  if (code >= 80 && code <= 82) return { condition: 'rain', label: 'Rain Showers' };
  if (code >= 95) return { condition: 'storm', label: 'Thunderstorm' };
  return { condition: 'cloudy', label: 'Cloudy' };
}

/** Absolute epoch hours for a local-naive ISO hour string ("2026-12-17T14:00"). */
function localIsoToAbsHour(iso: string, utcOffsetSeconds: number): number {
  const epochMs = Date.parse(`${iso}:00Z`) - utcOffsetSeconds * 1000;
  return epochMs / 3600000;
}

export async function geocodeCity(query: string): Promise<WeatherLocation[]> {
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(query)}&count=5&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
  const json = await res.json();
  const results = Array.isArray(json?.results) ? json.results : [];
  return results.map((r: any) => ({
    name: r.name,
    country: r.country ?? '',
    admin1: r.admin1,
    latitude: r.latitude,
    longitude: r.longitude,
    timezone: r.timezone ?? 'auto',
  }));
}

const cache = new Map<string, { data: RealWeatherData; at: number }>();
let inflight: Promise<RealWeatherData> | null = null;
let inflightKey = '';

export async function fetchRealWeather(loc: WeatherLocation, force = false): Promise<RealWeatherData> {
  const key = `${loc.latitude.toFixed(3)},${loc.longitude.toFixed(3)}`;
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  if (!force && inflight && inflightKey === key) return inflight;

  const url =
    `${FORECAST_URL}?latitude=${loc.latitude}&longitude=${loc.longitude}` +
    `&hourly=cloud_cover,temperature_2m,shortwave_radiation,weather_code` +
    `&past_days=2&forecast_days=5&timezone=auto`;

  const run = (async (): Promise<RealWeatherData> => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo request failed (${res.status})`);
    const json = await res.json();
    const hourly = json?.hourly;
    const utcOffsetSeconds = typeof json?.utc_offset_seconds === 'number' ? json.utc_offset_seconds : 0;
    if (!hourly || !Array.isArray(hourly.time)) throw new Error('Open-Meteo response missing hourly data');

    const hours: RealHour[] = [];
    for (let i = 0; i < hourly.time.length; i++) {
      const cloud = hourly.cloud_cover?.[i];
      const temperature = hourly.temperature_2m?.[i];
      if (typeof cloud !== 'number' || typeof temperature !== 'number') continue;
      const radiation = typeof hourly.shortwave_radiation?.[i] === 'number' ? hourly.shortwave_radiation[i] : 0;
      const code = typeof hourly.weather_code?.[i] === 'number' ? hourly.weather_code[i] : 3;
      const { condition, label } = wmoToCondition(code);
      hours.push({
        absHour: localIsoToAbsHour(hourly.time[i], utcOffsetSeconds),
        cloud: Math.max(0, Math.min(1, cloud / 100)),
        temperature,
        radiation,
        condition,
        label,
      });
    }
    if (hours.length === 0) throw new Error('Open-Meteo returned no usable hourly rows');

    const data: RealWeatherData = {
      location: loc,
      utcOffsetSeconds,
      fetchedAt: Date.now(),
      nowAbsHour: Date.now() / 3600000,
      hours,
    };
    cache.set(key, { data, at: Date.now() });
    return data;
  })();

  inflight = run;
  inflightKey = key;
  try {
    return await run;
  } finally {
    if (inflight === run) inflight = null;
  }
}

/** Nearest-hour lookup on the real series; null when outside coverage or too far from a sample. */
export function lookupRealHour(data: RealWeatherData, absHour: number): RealHour | null {
  const first = data.hours[0];
  const last = data.hours[data.hours.length - 1];
  if (!first || !last) return null;
  if (absHour < first.absHour - 0.75 || absHour > last.absHour + 0.75) return null;
  // Rows are hourly and ordered; index directly from the start of the series.
  const idx = Math.round(absHour - first.absHour);
  const hour = data.hours[idx];
  if (!hour) return null;
  return Math.abs(hour.absHour - absHour) <= 0.75 ? hour : null;
}

/** Solar scaling factor from real shortwave radiation (multiplies the engine's clear-sky curve). */
export function radiationScale(radiation: number): number {
  if (radiation <= 0) return 0;
  return Math.max(0, Math.min(1.2, radiation / RADIATION_NORM));
}

/**
 * Build a WeatherState timeline from real data starting at `fromAbsHour`.
 * Entries outside the real coverage carry real: false so the UI can label them.
 */
export function buildRealTimeline(
  data: RealWeatherData,
  fromAbsHour: number,
  count: number,
  fallbackForHour: (hour: number) => WeatherState
): { state: WeatherState; real: boolean }[] {
  const out: { state: WeatherState; real: boolean }[] = [];
  for (let i = 0; i < count; i++) {
    const abs = fromAbsHour + i;
    const hour = lookupRealHour(data, abs);
    if (hour) {
      out.push({
        state: {
          condition: hour.condition,
          cloudCover: hour.cloud,
          temperature: hour.temperature,
          solarImpact: solarMultiplierFromCloud(hour.cloud),
          label: hour.label,
        },
        real: true,
      });
    } else {
      out.push({ state: fallbackForHour(abs), real: false });
    }
  }
  return out;
}
