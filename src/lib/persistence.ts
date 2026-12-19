import { createClient } from '@supabase/supabase-js';
import type { SimulationConfig, SimulationMetrics } from '@/types';
import { DATA_PROVENANCE } from '@/simulation/realData';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export type RunType = 'live' | 'demo' | 'comparison' | 'scenario';

/** Describes which data sources produced a run (real datasets vs built-in models). */
export interface DataSourcesInfo {
  demand: Record<string, string>; // buildingId -> provenance key
  solar: string; // provenance key
  solarLocation?: string;
}

/** Build provenance from the simulation config: per-building demand source + solar source. */
export function buildDataSources(
  config: SimulationConfig,
  solarLocation?: { latitude: number; longitude: number } | null
): DataSourcesInfo {
  const demand: Record<string, string> = {};
  for (const b of config.buildings) {
    const source = b.demand?.demandSource ?? (b.demand?.customSchedule ? 'custom' : 'real');
    demand[b.id] = source === 'custom'
      ? 'custom-schedule'
      : source === 'builtin'
        ? DATA_PROVENANCE.builtin.key
        : DATA_PROVENANCE.demand.key;
  }
  return {
    demand,
    solar: DATA_PROVENANCE.solar.key,
    ...(solarLocation
      ? { solarLocation: `${solarLocation.latitude.toFixed(3)}, ${solarLocation.longitude.toFixed(3)}` }
      : {}),
  };
}

export interface HourlySummaryPoint {
  hour: number;
  timestamp: string;
  solar: number;
  demand: number;
  gridImport: number;
  gridExport: number;
  shared: number;
  cost: number;
  batterySoc: number;
}

export interface SavedRun {
  id: string;
  label: string;
  mode: string;
  run_type: RunType;
  config: SimulationConfig;
  metrics: SimulationMetrics & { savingsPct?: number };
  hourly_summary: HourlySummaryPoint[];
  created_at: string;
}

export interface SavedComparison {
  id: string;
  label: string;
  config: SimulationConfig;
  baseline: RunMetricsPayload;
  marl: RunMetricsPayload;
  mpc: RunMetricsPayload;
  created_at: string;
}

export interface RunMetricsPayload {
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

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.document !== 'undefined';
}

/** Collapse per-timestep history into one summary point per simulated hour. */
export function summarizeHistory(steps: { simTime: number; timestamp: string; totalSolar: number; totalDemand: number; totalGridImport: number; totalGridExport: number; totalEnergyShared: number; cumulativeCost: number; avgBatterySoc: number }[], timeStepMinutes = 15): HourlySummaryPoint[] {
  const dtHours = timeStepMinutes / 60;
  const byHour = new Map<number, HourlySummaryPoint>();
  for (const s of steps) {
    const hour = Math.floor(s.simTime) % 24;
    const prev = byHour.get(hour);
    if (prev) {
      prev.solar = Math.max(prev.solar, s.totalSolar);
      prev.demand = Math.max(prev.demand, s.totalDemand);
      prev.gridImport += s.totalGridImport * dtHours;
      prev.gridExport += s.totalGridExport * dtHours;
      prev.shared += s.totalEnergyShared * dtHours;
      prev.cost = s.cumulativeCost;
      prev.batterySoc = s.avgBatterySoc;
    } else {
      byHour.set(hour, {
        hour,
        timestamp: s.timestamp,
        solar: s.totalSolar,
        demand: s.totalDemand,
        gridImport: s.totalGridImport * dtHours,
        gridExport: s.totalGridExport * dtHours,
        shared: s.totalEnergyShared * dtHours,
        cost: s.cumulativeCost,
        batterySoc: s.avgBatterySoc,
      });
    }
  }
  return Array.from(byHour.values()).sort((a, b) => a.hour - b.hour);
}

/** Save a run. Returns the saved row, or null when storage is unavailable. */
export async function saveRun(
  label: string,
  mode: string,
  runType: RunType,
  config: SimulationConfig,
  metrics: RunMetricsPayload & { savingsPct?: number },
  hourlySummary: HourlySummaryPoint[],
  dataSources?: DataSourcesInfo
): Promise<SavedRun | null> {
  if (!isBrowser()) return null;
  try {
    const { data, error } = await supabase
      .from('simulation_runs')
      .insert({ label, mode, run_type: runType, config, metrics, hourly_summary: hourlySummary, data_sources: dataSources ?? null })
      .select()
      .maybeSingle();
    if (error) {
      console.error('saveRun failed:', error.message);
      return null;
    }
    return data as SavedRun;
  } catch (e) {
    console.error('saveRun failed:', e);
    return null;
  }
}

/** Save a full three-way comparison. */
export async function saveComparison(
  label: string,
  config: SimulationConfig,
  baseline: RunMetricsPayload,
  marl: RunMetricsPayload,
  mpc: RunMetricsPayload,
  dataSources?: DataSourcesInfo
): Promise<boolean> {
  if (!isBrowser()) return false;
  try {
    const { error } = await supabase.from('saved_comparisons').insert({
      label,
      config,
      baseline,
      marl,
      mpc,
      data_sources: dataSources ?? null,
    });
    if (error) {
      console.error('saveComparison failed:', error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error('saveComparison failed:', e);
    return false;
  }
}

export async function listRuns(limit = 50): Promise<SavedRun[]> {
  if (!isBrowser()) return [];
  try {
    const { data, error } = await supabase
      .from('simulation_runs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      console.error('listRuns failed:', error.message);
      return [];
    }
    return (data || []) as SavedRun[];
  } catch (e) {
    console.error('listRuns failed:', e);
    return [];
  }
}

export async function listComparisons(limit = 20): Promise<SavedComparison[]> {
  if (!isBrowser()) return [];
  try {
    const { data, error } = await supabase
      .from('saved_comparisons')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      console.error('listComparisons failed:', error.message);
      return [];
    }
    return (data || []) as SavedComparison[];
  } catch (e) {
    console.error('listComparisons failed:', e);
    return [];
  }
}

export async function deleteRun(id: string): Promise<boolean> {
  if (!isBrowser()) return false;
  const { error } = await supabase.from('simulation_runs').delete().eq('id', id);
  return !error;
}

// ===== MARL model registry =====

export interface MarlModelRow {
  id: string;
  version: number;
  label: string;
  weights: unknown;
  building_types: string[];
  eval_summary: Record<string, unknown>;
  trained_steps: number | null;
  base_rules: string | null;
  active: boolean;
  created_at: string;
}

export async function listMarlModels(limit = 25): Promise<MarlModelRow[]> {
  if (!isBrowser()) return [];
  try {
    const { data, error } = await supabase
      .from('marl_models')
      .select('id, version, label, building_types, eval_summary, trained_steps, base_rules, active, created_at')
      .order('version', { ascending: false })
      .limit(limit);
    if (error) {
      console.error('listMarlModels failed:', error.message);
      return [];
    }
    return (data || []) as MarlModelRow[];
  } catch (e) {
    console.error('listMarlModels failed:', e);
    return [];
  }
}

export async function getActiveMarlModel(): Promise<MarlModelRow | null> {
  if (!isBrowser()) return null;
  try {
    const { data, error } = await supabase
      .from('marl_models')
      .select('id, version, label, weights, building_types, eval_summary, trained_steps, base_rules, active, created_at')
      .eq('active', true)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.error('getActiveMarlModel failed:', error.message);
      return null;
    }
    return data as MarlModelRow | null;
  } catch (e) {
    console.error('getActiveMarlModel failed:', e);
    return null;
  }
}

/** Publish an uploaded model: inserts a new version and deactivates all others. */
export async function publishMarlModel(
  label: string,
  weights: unknown,
  buildingTypes: string[],
  evalSummary: Record<string, unknown>,
  trainedSteps: number | null,
  baseRules: string | null
): Promise<MarlModelRow | null> {
  if (!isBrowser()) return null;
  try {
    const { data: maxRow, error: maxErr } = await supabase
      .from('marl_models')
      .select('version')
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (maxErr) {
      console.error('publishMarlModel (max version) failed:', maxErr.message);
      return null;
    }
    const nextVersion = (maxRow?.version ?? 0) + 1;
    const { data, error } = await supabase
      .from('marl_models')
      .insert({
        version: nextVersion,
        label,
        weights,
        building_types: buildingTypes,
        eval_summary: evalSummary,
        trained_steps: trainedSteps,
        base_rules: baseRules,
        active: true,
      })
      .select()
      .maybeSingle();
    if (error) {
      console.error('publishMarlModel failed:', error.message);
      return null;
    }
    await supabase
      .from('marl_models')
      .update({ active: false })
      .neq('id', (data as MarlModelRow).id);
    return data as MarlModelRow;
  } catch (e) {
    console.error('publishMarlModel failed:', e);
    return null;
  }
}

export async function setActiveMarlModel(id: string): Promise<boolean> {
  if (!isBrowser()) return false;
  try {
    const { error: deactivateErr } = await supabase
      .from('marl_models')
      .update({ active: false })
      .neq('id', id);
    if (deactivateErr) {
      console.error('setActiveMarlModel (deactivate) failed:', deactivateErr.message);
      return false;
    }
    const { error } = await supabase.from('marl_models').update({ active: true }).eq('id', id);
    if (error) {
      console.error('setActiveMarlModel failed:', error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error('setActiveMarlModel failed:', e);
    return false;
  }
}
