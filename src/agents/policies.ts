import type {
  AgentObservation,
  AgentAction,
  BuildingState,
  SimulationConfig,
} from '@/types';

export interface PolicyContext {
  buildings: BuildingState[];
  config: SimulationConfig;
  hour: number;
}

/**
 * Baseline policy: each building acts independently with no coordination.
 * - Use local solar for demand
 * - Charge battery from surplus solar
 * - Discharge battery when deficit
 * - Import from grid when still deficit
 * - Export surplus to grid when battery full
 * - NO energy sharing between buildings
 */
export function baselinePolicy(
  obs: AgentObservation,
  _context: PolicyContext
): AgentAction {
  const surplus = obs.localSurplus; // solar - demand (can be negative = deficit)
  const batterySocPercent = obs.batterySocPercent;
  const canCharge = batterySocPercent < 100;
  const canDischarge = batterySocPercent > 20;

  // Default action
  let action: AgentAction = {
    type: 'use_solar',
    batteryChargeRate: 0,
    gridImportRate: 0,
    gridExportRate: 0,
    shareTargetId: null,
    shareAmount: 0,
    description: 'Using solar for local demand',
  };

  if (surplus > 0.1) {
    // Have surplus solar
    if (canCharge) {
      const chargeRate = Math.min(surplus, 10); // max charge rate 10 kW
      action = {
        type: 'charge_battery',
        batteryChargeRate: chargeRate,
        gridImportRate: 0,
        gridExportRate: 0,
        shareTargetId: null,
        shareAmount: 0,
        description: 'Charging battery from surplus solar',
      };
    } else {
      // Battery full, export to grid
      action = {
        type: 'export_grid',
        batteryChargeRate: 0,
        gridImportRate: 0,
        gridExportRate: surplus,
        shareTargetId: null,
        shareAmount: 0,
        description: 'Exporting surplus to grid (no sharing)',
      };
    }
  } else if (surplus < -0.1) {
    // Deficit
    const deficit = Math.abs(surplus);
    if (canDischarge) {
      const dischargeRate = Math.min(deficit, 10);
      action = {
        type: 'discharge_battery',
        batteryChargeRate: -dischargeRate,
        gridImportRate: Math.max(0, deficit - dischargeRate),
        gridExportRate: 0,
        shareTargetId: null,
        shareAmount: 0,
        description: 'Discharging battery for local demand',
      };
    } else {
      action = {
        type: 'import_grid',
        batteryChargeRate: 0,
        gridImportRate: deficit,
        gridExportRate: 0,
        shareTargetId: null,
        shareAmount: 0,
        description: 'Importing from grid (battery low)',
      };
    }
  }

  return action;
}

/**
 * Cooperative MARL policy simulator.
 * This is a deterministic cooperative policy that approximates what a trained
 * MAPPO/PPO model would do. It considers the cluster-wide state and coordinates
 * energy sharing between buildings.
 *
 * Architecture note: this function has the same interface that a real trained
 * model would use (observation -> action). It can be replaced with a network
 * inference call without changing the simulation engine.
 */
export function marlPolicy(
  obs: AgentObservation,
  context: PolicyContext
): AgentAction {
  const surplus = obs.localSurplus;
  const batterySocPercent = obs.batterySocPercent;
  const canCharge = batterySocPercent < 100;
  const canDischarge = batterySocPercent > 20;
  const isPeakPrice = obs.priceTier === 'peak';

  // Default
  let action: AgentAction = {
    type: 'use_solar',
    batteryChargeRate: 0,
    gridImportRate: 0,
    gridExportRate: 0,
    shareTargetId: null,
    shareAmount: 0,
    description: 'Using solar for local demand',
  };

  if (surplus > 0.1) {
    // We have surplus. Check if any neighbor has a deficit.
    const deficitNeighbors: { id: string; deficit: number }[] = [];
    for (let i = 0; i < obs.neighborIds.length; i++) {
      const nSurplus = obs.neighborSurplus[i];
      if (nSurplus < -0.1) {
        deficitNeighbors.push({
          id: obs.neighborIds[i],
          deficit: Math.abs(nSurplus),
        });
      }
    }

    if (deficitNeighbors.length > 0 && context.config.energySharingLimit > 0) {
      // Share surplus with the largest-deficit neighbor first
      deficitNeighbors.sort((a, b) => b.deficit - a.deficit);
      const target = deficitNeighbors[0];
      const shareAmount = Math.min(
        surplus,
        target.deficit,
        context.config.energySharingLimit
      );

      if (shareAmount > 0.1) {
        const remainingSurplus = surplus - shareAmount;
        // If still surplus after sharing, charge battery
        let chargeRate = 0;
        if (remainingSurplus > 0.1 && canCharge) {
          chargeRate = Math.min(remainingSurplus, 10);
        }

        let exportRate = 0;
        const afterCharge = remainingSurplus - chargeRate;
        if (afterCharge > 0.1 && !canCharge) {
          exportRate = remainingSurplus;
        }

        action = {
          type: 'share_energy',
          batteryChargeRate: chargeRate,
          gridImportRate: 0,
          gridExportRate: exportRate,
          shareTargetId: target.id,
          shareAmount: shareAmount,
          description: `Sharing ${shareAmount.toFixed(1)} kW with ${target.id}`,
        };
        return action;
      }
    }

    // No neighbors to share with — charge battery, then export
    if (canCharge) {
      const chargeRate = Math.min(surplus, 10);
      const afterCharge = surplus - chargeRate;
      action = {
        type: 'charge_battery',
        batteryChargeRate: chargeRate,
        gridImportRate: 0,
        gridExportRate: afterCharge > 0.1 ? afterCharge : 0,
        shareTargetId: null,
        shareAmount: 0,
        description: 'Charging battery from surplus solar',
      };
    } else {
      // During peak price, prefer export; otherwise also export
      action = {
        type: 'export_grid',
        batteryChargeRate: 0,
        gridImportRate: 0,
        gridExportRate: surplus,
        shareTargetId: null,
        shareAmount: 0,
        description: 'Exporting surplus to grid',
      };
    }
  } else if (surplus < -0.1) {
    // Deficit — try to receive from sharing (handled by other agents),
    // then discharge battery, then import from grid
    const deficit = Math.abs(surplus);

    // During peak price, prefer battery discharge to avoid high grid cost
    if (canDischarge) {
      const dischargeRate = Math.min(deficit, 10);
      const remainingDeficit = deficit - dischargeRate;
      action = {
        type: 'discharge_battery',
        batteryChargeRate: -dischargeRate,
        gridImportRate: Math.max(0, remainingDeficit),
        gridExportRate: 0,
        shareTargetId: null,
        shareAmount: 0,
        description: isPeakPrice
          ? 'Discharging battery (peak price avoidance)'
          : 'Discharging battery for local demand',
      };
    } else {
      action = {
        type: 'import_grid',
        batteryChargeRate: 0,
        gridImportRate: deficit,
        gridExportRate: 0,
        shareTargetId: null,
        shareAmount: 0,
        description: 'Importing from grid (battery depleted)',
      };
    }
  }

  return action;
}

/**
 * Build agent observation from building state and cluster context.
 */
export function buildObservation(
  building: BuildingState,
  allBuildings: BuildingState[],
  hour: number,
  gridPrice: number,
  priceTier: 'off-peak' | 'normal' | 'peak',
  config: SimulationConfig
): AgentObservation {
  const surplus = building.solarOutput - building.demand;
  const clusterRenewable = allBuildings.reduce(
    (sum, b) => sum + Math.max(0, b.solarOutput),
    0
  );
  const clusterDemand = allBuildings.reduce((sum, b) => sum + b.demand, 0);

  const neighborSurplus: number[] = [];
  const neighborIds: string[] = [];
  for (const b of allBuildings) {
    if (b.id !== building.id) {
      neighborSurplus.push(b.solarOutput - b.demand);
      neighborIds.push(b.id);
    }
  }

  return {
    time: hour,
    solarGeneration: building.solarOutput,
    demand: building.demand,
    batterySoc: building.battery.soc,
    batteryCapacity: building.battery.capacity,
    batterySocPercent: (building.battery.soc / building.battery.capacity) * 100,
    gridPrice,
    priceTier,
    localSurplus: surplus,
    clusterRenewableAvailable: clusterRenewable,
    clusterTotalDemand: clusterDemand,
    neighborSurplus,
    neighborIds,
    previousAction: building.action,
  };
}
