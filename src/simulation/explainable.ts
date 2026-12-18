import type { ExplainableDecision, DecisionFactor, BuildingState, SimulationConfig } from '@/types';
import { getGridPrice, getPriceTier } from './config';

/**
 * Explainable AI module.
 * Generates human-readable reasoning for each agent's decision.
 * This is NOT exposing internal model weights — it's showing interpretable
 * decision factors that explain WHY the agent chose its action.
 */

export function explainDecision(
  building: BuildingState,
  config: SimulationConfig,
  hour: number
): ExplainableDecision {
  const gridPrice = getGridPrice(hour, config);
  const priceTier = getPriceTier(hour, config);
  const socPct = (building.battery.soc / building.battery.capacity) * 100;
  const surplus = building.solarOutput - building.demand;

  const factors: DecisionFactor[] = [];
  let reasoning = '';
  let confidence = 0.5;

  // Factor: Solar generation
  factors.push({
    label: 'Solar Generation',
    value: `${building.solarOutput.toFixed(1)} kW`,
    weight: building.solarOutput > building.demand ? 'positive' : 'neutral',
    description: building.solarOutput > building.demand
      ? 'Solar exceeds local demand — surplus available'
      : 'Solar insufficient for local demand',
  });

  // Factor: Current demand
  factors.push({
    label: 'Current Demand',
    value: `${building.demand.toFixed(1)} kW`,
    weight: building.demand > 10 ? 'negative' : 'neutral',
    description: building.demand > 10
      ? 'High demand period — energy needed'
      : 'Moderate demand level',
  });

  // Factor: Battery SOC
  factors.push({
    label: 'Battery SOC',
    value: `${socPct.toFixed(0)}%`,
    weight: socPct > 60 ? 'positive' : socPct < 30 ? 'negative' : 'neutral',
    description: socPct > 80
      ? 'Battery nearly full — limited charge capacity'
      : socPct < 30
      ? 'Battery low — limited discharge capacity'
      : 'Battery at moderate level — flexible',
  });

  // Factor: Grid price
  factors.push({
    label: 'Grid Price',
    value: `$${gridPrice.toFixed(3)}/kWh (${priceTier})`,
    weight: priceTier === 'peak' ? 'negative' : priceTier === 'off-peak' ? 'positive' : 'neutral',
    description: priceTier === 'peak'
      ? 'Peak pricing — avoid grid imports'
      : priceTier === 'off-peak'
      ? 'Off-peak pricing — grid import cheaper'
      : 'Normal pricing in effect',
  });

  // Factor: Energy sharing
  if (building.energySharedOut > 0.1) {
    factors.push({
      label: 'Energy Sharing',
      value: `→ ${building.energySharedOut.toFixed(1)} kW`,
      weight: 'positive',
      description: 'Sharing surplus with cluster neighbor — cooperative action',
    });
  }
  if (building.energySharedIn > 0.1) {
    factors.push({
      label: 'Energy Received',
      value: `← ${building.energySharedIn.toFixed(1)} kW`,
      weight: 'positive',
      description: 'Receiving energy from cluster neighbor — cooperative benefit',
    });
  }

  // Factor: Surplus/deficit
  factors.push({
    label: 'Net Balance',
    value: `${surplus >= 0 ? '+' : ''}${surplus.toFixed(1)} kW`,
    weight: surplus > 0 ? 'positive' : 'negative',
    description: surplus > 0
      ? 'Energy surplus available for storage or sharing'
      : 'Energy deficit — need battery or grid support',
  });

  // Generate reasoning text based on action
  switch (building.action) {
    case 'charge_battery':
      reasoning = `Charging battery from ${building.solarOutput.toFixed(1)} kW solar surplus. ` +
        `Battery at ${socPct.toFixed(0)}% — storing energy for later use.`;
      confidence = 0.85 + Math.random() * 0.1;
      break;
    case 'discharge_battery':
      reasoning = `Discharging battery to cover ${Math.abs(surplus).toFixed(1)} kW deficit` +
        (priceTier === 'peak' ? ' during peak pricing — avoiding expensive grid imports' : '') +
        `. Battery at ${socPct.toFixed(0)}%.`;
      confidence = 0.88 + Math.random() * 0.08;
      break;
    case 'share_energy':
      reasoning = `Sharing ${building.energySharedOut.toFixed(1)} kW surplus with a cluster neighbor ` +
        `instead of exporting to grid at $${gridPrice.toFixed(3)}/kWh. ` +
        `Cooperative action improves cluster-wide efficiency.`;
      confidence = 0.92;
      break;
    case 'import_grid':
      reasoning = `Importing ${building.gridImport.toFixed(1)} kW from grid. ` +
        `Local solar (${building.solarOutput.toFixed(1)} kW) and battery (${socPct.toFixed(0)}%) ` +
        `cannot meet demand (${building.demand.toFixed(1)} kW).` +
        (priceTier === 'peak' ? ' Peak pricing in effect — higher cost incurred.' : '');
      confidence = 0.65;
      break;
    case 'export_grid':
      reasoning = `Exporting ${building.gridExport.toFixed(1)} kW surplus to grid. ` +
        `Battery at ${socPct.toFixed(0)}% and no cluster neighbors need energy.`;
      confidence = 0.7;
      break;
    case 'use_solar':
      reasoning = `Using solar directly for local demand. ` +
        `Solar (${building.solarOutput.toFixed(1)} kW) approximately matches demand (${building.demand.toFixed(1)} kW).`;
      confidence = 0.9;
      break;
    default:
      reasoning = `Idle — no significant energy action needed at this time.`;
      confidence = 0.5;
  }

  return {
    buildingId: building.id,
    buildingName: building.name,
    agentLabel: building.agentLabel,
    action: building.actionDescription,
    reasoning,
    factors,
    confidence: parseFloat(Math.min(0.99, confidence).toFixed(2)),
  };
}

export function explainAllDecisions(
  buildings: BuildingState[],
  config: SimulationConfig,
  hour: number
): ExplainableDecision[] {
  return buildings.map((b) => explainDecision(b, config, hour));
}
