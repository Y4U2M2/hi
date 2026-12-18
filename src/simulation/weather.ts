import { cloudCoverAt, solarMultiplierFromCloud } from './config';
import type { SimulationConfig, WeatherState, WeatherCondition } from '@/types';

// Re-export the model functions so the whole app has one weather source.
export { cloudCoverAt, solarMultiplierFromCloud };

/**
 * Map cloud cover to a displayable weather condition.
 * The simulation engine's solar output is driven by solarMultiplierFromCloud,
 * so the solarImpact here always matches what the engines actually used.
 */
export function getWeatherFromCloudCover(cloudCover: number, hour: number): WeatherState {
  let condition: WeatherCondition = 'clear';
  let label = 'Clear Sky';
  let temp = 22;

  if (cloudCover < 0.15) {
    condition = 'clear';
    label = 'Clear Sky';
    temp = 24 + Math.sin(hour * 0.3) * 4;
  } else if (cloudCover < 0.4) {
    condition = 'partly_cloudy';
    label = 'Partly Cloudy';
    temp = 21 + Math.sin(hour * 0.3) * 3;
  } else if (cloudCover < 0.7) {
    condition = 'cloudy';
    label = 'Cloudy';
    temp = 18 + Math.sin(hour * 0.3) * 2;
  } else if (cloudCover < 0.9) {
    condition = 'rain';
    label = 'Light Rain';
    temp = 15 + Math.sin(hour * 0.3) * 2;
  } else {
    condition = 'storm';
    label = 'Heavy Storm';
    temp = 13;
  }

  return {
    condition,
    cloudCover,
    temperature: parseFloat(temp.toFixed(1)),
    solarImpact: solarMultiplierFromCloud(cloudCover),
    label,
  };
}

/**
 * 24-hour weather timeline for a given day seed — the same model the engine
 * samples its daily cloud cover from, so forecasts match reality.
 */
export function generateWeatherTimeline(
  fromHour: number,
  config: SimulationConfig,
  daySeed: number = 42
): WeatherState[] {
  const timeline: WeatherState[] = [];
  for (let i = 0; i < 24; i++) {
    const h = (fromHour + i) % 24;
    // Advance day seed if we wrap past midnight
    const wrappedDays = Math.floor((fromHour + i) / 24);
    const cloud = cloudCoverAt(h, daySeed + wrappedDays * 7, config.solarVariability);
    timeline.push(getWeatherFromCloudCover(cloud, h));
  }
  return timeline;
}
