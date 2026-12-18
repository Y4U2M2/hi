import type { AgentScore, SimulationStep, SimulationConfig } from '@/types';

/**
 * Agent leaderboard module.
 * Scores each agent based on their performance across multiple metrics.
 * Scores are calculated from simulation history — not hardcoded.
 */

export function computeAgentScores(
  history: SimulationStep[],
  config: SimulationConfig
): AgentScore[] {
  if (history.length === 0) return [];

  const dtHours = config.timeStepMinutes / 60;

  return config.buildings.map((bConfig) => {
    let totalReward = 0;
    let totalSolar = 0;
    let totalSolarUtilized = 0;
    let totalGridImport = 0;
    let totalDemand = 0;
    let totalShared = 0;
    let totalCharge = 0;
    let totalDischarge = 0;

    for (const step of history) {
      const b = step.buildings.find((bl) => bl.id === bConfig.id);
      if (!b) continue;
      totalReward += b.reward;
      totalSolar += b.solarOutput * dtHours;
      totalSolarUtilized += b.solarUtilized * dtHours;
      totalGridImport += b.gridImport * dtHours;
      totalDemand += b.demand * dtHours;
      totalShared += b.energySharedOut * dtHours;
      totalCharge += b.battery.chargePower * dtHours;
      totalDischarge += b.battery.dischargePower * dtHours;
    }

    const solarUtilization = totalSolar > 0 ? (totalSolarUtilized / totalSolar) * 100 : 0;
    const gridDependence = totalDemand > 0 ? (totalGridImport / totalDemand) * 100 : 0;
    const batteryEfficiency = (totalCharge + totalDischarge) > 0
      ? Math.min(100, (Math.min(totalCharge, totalDischarge) / Math.max(totalCharge, totalDischarge + 0.01)) * 100)
      : 50;

    // Overall score: weighted combination (0-100 scale)
    // Higher solar utilization, lower grid dependence, more sharing = better
    const overallScore = Math.round(
      Math.max(0, Math.min(100,
        solarUtilization * 0.3 +
        (100 - gridDependence) * 0.3 +
        Math.min(100, totalShared * 2) * 0.2 +
        batteryEfficiency * 0.1 +
        Math.max(0, Math.min(100, 50 + totalReward)) * 0.1
      ))
    );

    return {
      buildingId: bConfig.id,
      buildingName: bConfig.name,
      agentLabel: bConfig.agentLabel,
      totalReward: parseFloat(totalReward.toFixed(2)),
      solarUtilization: parseFloat(solarUtilization.toFixed(1)),
      gridDependence: parseFloat(gridDependence.toFixed(1)),
      energyShared: parseFloat(totalShared.toFixed(2)),
      batteryEfficiency: parseFloat(batteryEfficiency.toFixed(1)),
      overallScore,
    };
  }).sort((a, b) => b.overallScore - a.overallScore);
}
