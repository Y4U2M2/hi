import type { AnomalyAlert, SimulationStep, BuildingState } from '@/types';

/**
 * Anomaly detection module.
 * Detects unusual energy patterns by comparing current values against
 * expected ranges derived from historical data.
 *
 * Clearly labeled as simulated anomaly detection (rule-based heuristics,
 * not a trained ML model). The architecture supports replacing this with
 * a real anomaly detection model later.
 */

export interface AnomalyDetectorConfig {
  demandSpikeThreshold: number; // factor above expected
  solarDropThreshold: number; // factor below expected
  batteryDrainThreshold: number; // SOC drop per step
  gridOverloadThreshold: number; // kW
}

export const DEFAULT_ANOMALY_CONFIG: AnomalyDetectorConfig = {
  demandSpikeThreshold: 1.8,
  solarDropThreshold: 0.3,
  batteryDrainThreshold: 15,
  gridOverloadThreshold: 25,
};

export function detectAnomalies(
  currentStep: SimulationStep | null,
  history: SimulationStep[],
  config: AnomalyDetectorConfig = DEFAULT_ANOMALY_CONFIG
): AnomalyAlert[] {
  if (!currentStep || history.length < 4) return [];

  const alerts: AnomalyAlert[] = [];
  const recentHistory = history.slice(-12);

  for (const b of currentStep.buildings) {
    // Build expected demand from recent history
    const historicalDemands = recentHistory
      .map((s) => s.buildings.find((bl) => bl.id === b.id)?.demand || 0)
      .filter((d) => d > 0);
    const avgDemand = historicalDemands.length > 0
      ? historicalDemands.reduce((s, d) => s + d, 0) / historicalDemands.length
      : b.demand;

    // Demand spike
    if (avgDemand > 0 && b.demand > avgDemand * config.demandSpikeThreshold) {
      alerts.push({
        id: `anomaly-demand-${b.id}-${currentStep.timestep}`,
        buildingId: b.id,
        buildingName: b.name,
        type: 'demand_spike',
        severity: b.demand > avgDemand * 2.5 ? 'high' : b.demand > avgDemand * 2 ? 'medium' : 'low',
        message: `Demand spike detected: ${b.demand.toFixed(1)} kW vs expected ${avgDemand.toFixed(1)} kW`,
        expectedValue: parseFloat(avgDemand.toFixed(2)),
        actualValue: parseFloat(b.demand.toFixed(2)),
        timestamp: currentStep.timestamp,
        hour: currentStep.simTime,
      });
    }

    // Solar drop
    const historicalSolar = recentHistory
      .map((s) => s.buildings.find((bl) => bl.id === b.id)?.solarOutput || 0)
      .filter((s) => s > 0);
    if (historicalSolar.length > 0) {
      const avgSolar = historicalSolar.reduce((s, d) => s + d, 0) / historicalSolar.length;
      if (avgSolar > 5 && b.solarOutput < avgSolar * config.solarDropThreshold) {
        alerts.push({
          id: `anomaly-solar-${b.id}-${currentStep.timestep}`,
          buildingId: b.id,
          buildingName: b.name,
          type: 'solar_drop',
          severity: b.solarOutput < avgSolar * 0.15 ? 'high' : 'medium',
          message: `Solar generation drop: ${b.solarOutput.toFixed(1)} kW vs expected ${avgSolar.toFixed(1)} kW`,
          expectedValue: parseFloat(avgSolar.toFixed(2)),
          actualValue: parseFloat(b.solarOutput.toFixed(2)),
          timestamp: currentStep.timestamp,
          hour: currentStep.simTime,
        });
      }
    }

    // Battery drain
    if (history.length >= 2) {
      const prevStep = history[history.length - 2];
      const prevB = prevStep.buildings.find((bl) => bl.id === b.id);
      if (prevB) {
        const socDrop = (prevB.battery.soc - b.battery.soc);
        if (socDrop > config.batteryDrainThreshold) {
          alerts.push({
            id: `anomaly-battery-${b.id}-${currentStep.timestep}`,
            buildingId: b.id,
            buildingName: b.name,
            type: 'battery_drain',
            severity: socDrop > config.batteryDrainThreshold * 1.5 ? 'high' : 'medium',
            message: `Rapid battery discharge: ${socDrop.toFixed(1)} kWh in one step`,
            expectedValue: 0,
            actualValue: parseFloat(socDrop.toFixed(2)),
            timestamp: currentStep.timestamp,
            hour: currentStep.simTime,
          });
        }
      }
    }

    // Grid overload
    if (b.gridImport > config.gridOverloadThreshold) {
      alerts.push({
        id: `anomaly-grid-${b.id}-${currentStep.timestep}`,
        buildingId: b.id,
        buildingName: b.name,
        type: 'grid_overload',
        severity: b.gridImport > config.gridOverloadThreshold * 1.5 ? 'high' : 'medium',
        message: `High grid import: ${b.gridImport.toFixed(1)} kW`,
        expectedValue: config.gridOverloadThreshold,
        actualValue: parseFloat(b.gridImport.toFixed(2)),
        timestamp: currentStep.timestamp,
        hour: currentStep.simTime,
      });
    }
  }

  return alerts;
}

/**
 * Generate predictive alerts based on forecast data.
 */
export function generatePredictiveAlerts(
  forecast: { hour: number; solar: number; demand: number; priceTier: string }[],
  currentHour: number
): { id: string; type: 'high_demand' | 'solar_surplus' | 'battery_insufficient' | 'peak_grid_risk'; message: string; predictedTime: string; hoursAhead: number; severity: 'info' | 'warning' | 'critical' }[] {
  const alerts: any[] = [];

  for (let i = 0; i < forecast.length; i++) {
    const f = forecast[i];
    const hoursAhead = i + 1;
    const time = `${String(Math.floor(f.hour)).padStart(2, '0')}:00`;

    if (f.demand > 60 && f.solar < 20) {
      alerts.push({
        id: `pred-high-demand-${i}`,
        type: 'high_demand' as const,
        message: `High demand period predicted: ${f.demand.toFixed(0)} kW with low solar (${f.solar.toFixed(0)} kW)`,
        predictedTime: time,
        hoursAhead,
        severity: hoursAhead < 3 ? 'warning' as const : 'info' as const,
      });
    }

    if (f.solar > 100 && f.demand < 50) {
      alerts.push({
        id: `pred-surplus-${i}`,
        type: 'solar_surplus' as const,
        message: `Solar surplus predicted: ${f.solar.toFixed(0)} kW generation vs ${f.demand.toFixed(0)} kW demand`,
        predictedTime: time,
        hoursAhead,
        severity: 'info' as const,
      });
    }

    if (f.priceTier === 'peak' && f.demand > 40) {
      alerts.push({
        id: `pred-peak-${i}`,
        type: 'peak_grid_risk' as const,
        message: `Peak grid pricing period with high demand expected at ${time}`,
        predictedTime: time,
        hoursAhead,
        severity: hoursAhead < 2 ? 'critical' as const : 'warning' as const,
      });
    }
  }

  return alerts.slice(0, 5);
}
