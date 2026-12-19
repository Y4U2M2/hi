import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { SimulationEngine } from '@/simulation/engine';
import { loadMPCSolver } from '@/agents/mpc';
import { DEFAULT_CONFIG } from '@/simulation/config';
import { cloudCoverAt, getWeatherFromCloudCover } from '@/simulation/weather';
import { fetchRealWeather, loadWeatherLocation, saveWeatherLocation, lookupRealHour, DEFAULT_LOCATION, type WeatherLocation, type RealWeatherData } from '@/simulation/realWeather';
import { saveRun, saveComparison, summarizeHistory, listRuns, getActiveMarlModel, publishMarlModel, setActiveMarlModel, listMarlModels, buildDataSources, type SavedRun, type MarlModelRow } from '@/lib/persistence';
import { parseMarlModel, buildObservationVector, mapModelAction, type LoadedMarlModel } from '@/agents/marlModel';
import type { SimulationConfig, SimulationStep, WeatherState } from '@/types';

export type SimulationSpeed = 0.5 | 1 | 2 | 5 | 10;

export interface SimulationHook {
  engine: SimulationEngine;
  currentStep: SimulationStep | null;
  isRunning: boolean;
  speed: SimulationSpeed;
  mode: 'baseline' | 'marl' | 'mpc';
  mpcReady: boolean;
  simTime: string;
  dayCount: number;
  config: SimulationConfig;
  weather: WeatherState;
  weatherIsReal: boolean;
  weatherLocation: WeatherLocation;
  setWeatherLocation: (loc: WeatherLocation) => void;
  realWeather: RealWeatherData | null;
  cloudOverride: number | null;
  setCloudOverride: (value: number | null) => void;
  marlModel: LoadedMarlModel | null;
  modelVersions: MarlModelRow[];
  refreshMarlModel: () => Promise<void>;
  uploadMarlModel: (label: string, weights: unknown, buildingTypes: string[], evalSummary: Record<string, unknown>, trainedSteps: number | null, baseRules: string | null) => Promise<boolean>;
  activateMarlModel: (id: string) => Promise<boolean>;
  start: () => void;
  pause: () => void;
  reset: () => void;
  setSpeed: (s: SimulationSpeed) => void;
  setMode: (m: 'baseline' | 'marl' | 'mpc') => void;
  updateConfig: (partial: Partial<SimulationConfig>) => void;
  stepOnce: () => void;
  runDemo: () => void;
  isDemoRunning: boolean;
  demoComplete: boolean;
  exportCSV: () => string;
  savedRuns: SavedRun[];
  refreshSavedRuns: () => void;
}

export function useSimulation(): SimulationHook {
  const engineRef = useRef<SimulationEngine>(new SimulationEngine(DEFAULT_CONFIG));
  const [, forceUpdate] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [speed, setSpeedState] = useState<SimulationSpeed>(2);
  const [mode, setModeState] = useState<'baseline' | 'marl' | 'mpc'>('mpc');
  const [simTime, setSimTime] = useState('00:00');
  const [dayCount, setDayCount] = useState(1);
  const [currentStep, setCurrentStep] = useState<SimulationStep | null>(null);
  const [isDemoRunning, setIsDemoRunning] = useState(false);
  const [demoComplete, setDemoComplete] = useState(false);
  const [savedRuns, setSavedRuns] = useState<SavedRun[]>([]);
  const [mpcReady, setMpcReady] = useState(false);
  const [cloudOverride, setCloudOverrideState] = useState<number | null>(null);
  const [marlModel, setMarlModel] = useState<LoadedMarlModel | null>(null);
  const [modelVersions, setModelVersions] = useState<MarlModelRow[]>([]);
  const [weatherLocation, setWeatherLocationState] = useState<WeatherLocation>(loadWeatherLocation);
  const [realWeather, setRealWeather] = useState<RealWeatherData | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const demoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadMPCSolver()
      .then((solver) => {
        if (!cancelled) {
          engineRef.current.attachMPCSolver(solver);
          setMpcReady(true);
        }
      })
      .catch((error: unknown) => {
        console.error('MPC optimizer failed to load', error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const triggerRender = useCallback(() => {
    forceUpdate((n) => n + 1);
  }, []);

  const tick = useCallback(() => {
    const engine = engineRef.current;
    const step = engine.step();
    setCurrentStep(step);
    setSimTime(step.timestamp);
    setDayCount(engine.dayCount);
    triggerRender();
  }, [triggerRender]);

  // Main simulation loop
  useEffect(() => {
    if (isRunning && !isDemoRunning) {
      const intervalMs = 1000 / speed;
      intervalRef.current = setInterval(tick, intervalMs);
      return () => {
        if (intervalRef.current) clearInterval(intervalRef.current);
      };
    }
  }, [isRunning, speed, isDemoRunning, tick]);

  const start = useCallback(() => {
    setDemoComplete(false);
    setIsRunning(true);
  }, []);

  const pause = useCallback(() => {
    setIsRunning(false);
    if (demoTimeoutRef.current) clearTimeout(demoTimeoutRef.current);
    setIsDemoRunning(false);
  }, []);

  const reset = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (demoTimeoutRef.current) clearTimeout(demoTimeoutRef.current);
    setIsRunning(false);
    setIsDemoRunning(false);
    setDemoComplete(false);
    const engine = engineRef.current;
    engine.reset();
    setCurrentStep(null);
    setSimTime('00:00');
    setDayCount(1);
    triggerRender();
  }, [triggerRender]);

  const setSpeed = useCallback((s: SimulationSpeed) => {
    setSpeedState(s);
  }, []);

  const setMode = useCallback((m: 'baseline' | 'marl' | 'mpc') => {
    if (demoTimeoutRef.current) clearTimeout(demoTimeoutRef.current);
    setIsDemoRunning(false);
    setDemoComplete(false);
    const engine = engineRef.current;
    engine.setMode(m);
    engine.reset();
    setModeState(m);
    setCurrentStep(null);
    setSimTime('00:00');
    setDayCount(1);
    triggerRender();
  }, [triggerRender]);

  const stepOnce = useCallback(() => {
    if (!isRunning) tick();
  }, [isRunning, tick]);

  const updateConfig = useCallback((partial: Partial<SimulationConfig>) => {
    engineRef.current.updateConfig(partial);
    if (partial.mode) setModeState(partial.mode);
    triggerRender();
  }, [triggerRender]);

  const setCloudOverride = useCallback((value: number | null) => {
    engineRef.current.setCloudOverride(value);
    setCloudOverrideState(value);
    triggerRender();
  }, [triggerRender]);

  const setWeatherLocation = useCallback((loc: WeatherLocation) => {
    setWeatherLocationState(loc);
    saveWeatherLocation(loc);
    setRealWeather(null);
  }, []);

  // Fetch real weather (Open-Meteo) for the chosen location; refetch on change.
  useEffect(() => {
    let cancelled = false;
    fetchRealWeather(weatherLocation)
      .then((data) => {
        if (!cancelled) setRealWeather(data);
      })
      .catch((error: unknown) => {
        console.error('Real weather fetch failed, using simulated weather:', error);
      });
    return () => {
      cancelled = true;
    };
  }, [weatherLocation]);

  // Feed real cloud cover + radiation into the engine (respects the cloud slider override).
  useEffect(() => {
    if (!realWeather) return;
    engineRef.current.attachRealWeather((absHour) => {
      const hour = lookupRealHour(realWeather, absHour);
      return hour ? { cloud: hour.cloud, radiation: hour.radiation } : null;
    });
    triggerRender();
    return () => {
      engineRef.current.attachRealWeather(null);
    };
  }, [realWeather, triggerRender]);

  // Point the engine's solar curve at the real ERA5 typical-irradiance profile
  // for the selected location. Month follows the simulated day count so long
  // runs drift through the seasonal curve.
  useEffect(() => {
    const loc = weatherLocation ?? DEFAULT_LOCATION;
    engineRef.current.solarLocation = {
      latitude: loc.latitude,
      longitude: loc.longitude,
      month: new Date().getMonth(),
    };
    triggerRender();
  }, [weatherLocation, triggerRender]);

  const refreshSavedRuns = useCallback(() => {
    listRuns(30).then(setSavedRuns);
  }, []);

  // Load saved runs on mount
  useEffect(() => {
    refreshSavedRuns();
  }, [refreshSavedRuns]);

  const refreshMarlModel = useCallback(async () => {
    const [active, versions] = await Promise.all([getActiveMarlModel(), listMarlModels()]);
    setModelVersions(versions);
    try {
      setMarlModel(active ? parseMarlModel(active.weights) : null);
    } catch (e) {
      console.error('Failed to parse active MARL model:', e);
      setMarlModel(null);
    }
  }, []);

  useEffect(() => {
    refreshMarlModel();
  }, [refreshMarlModel]);

  useEffect(() => {
    engineRef.current.attachMarlModel(marlModel);
  }, [marlModel]);

  const uploadMarlModel = useCallback(async (
    label: string,
    weights: unknown,
    buildingTypes: string[],
    evalSummary: Record<string, unknown>,
    trainedSteps: number | null,
    baseRules: string | null
  ): Promise<boolean> => {
    const published = await publishMarlModel(label, weights, buildingTypes, evalSummary, trainedSteps, baseRules);
    if (!published) return false;
    await refreshMarlModel();
    return true;
  }, [refreshMarlModel]);

  const activateMarlModel = useCallback(async (id: string): Promise<boolean> => {
    const ok = await setActiveMarlModel(id);
    if (ok) await refreshMarlModel();
    return ok;
  }, [refreshMarlModel]);

  const runDemo = useCallback(() => {
    const engine = engineRef.current;
    setIsRunning(false);
    setIsDemoRunning(true);
    setDemoComplete(false);
    engine.reset();

    const totalSteps = Math.floor((24 * 60) / engine.config.timeStepMinutes);
    const stepDelay = 150; // ms per step for demo

    let stepIndex = 0;
    const runStep = () => {
      if (stepIndex >= totalSteps) {
        setIsDemoRunning(false);
        setDemoComplete(true);
        // Persist the completed run so it survives refreshes
        const metrics = engine.computeMetricsFromHistory(engine.history);
        saveRun(
          `Demo · ${new Date().toLocaleString()}`,
          engine.config.mode,
          'demo',
          engine.config,
          metrics,
          summarizeHistory(engine.history, engine.config.timeStepMinutes),
          buildDataSources(engine.config, engine.solarLocation)
        ).then((saved) => {
          if (saved) refreshSavedRuns();
        });
        triggerRender();
        return;
      }
      const step = engine.step();
      setCurrentStep(step);
      setSimTime(step.timestamp);
      setDayCount(engine.dayCount);
      triggerRender();
      stepIndex++;
      demoTimeoutRef.current = setTimeout(runStep, stepDelay);
    };
    runStep();
  }, [triggerRender, refreshSavedRuns]);

  const exportCSV = useCallback((): string => {
    const engine = engineRef.current;
    const history = engine.history;
    if (history.length === 0) return '';

    const headers = [
      'timestamp', 'building_id', 'building_name', 'solar_generation_kW',
      'demand_kW', 'battery_soc_kWh', 'battery_soc_pct',
      'battery_charge_kW', 'battery_discharge_kW',
      'grid_import_kW', 'grid_export_kW',
      'energy_shared_out_kW', 'energy_shared_in_kW',
      'action', 'reward', 'electricity_price',
    ];

    const rows: string[] = [headers.join(',')];

    for (const step of history) {
      for (const b of step.buildings) {
        const socPct = ((b.battery.soc / b.battery.capacity) * 100).toFixed(2);
        rows.push([
          step.timestamp,
          b.id,
          b.name,
          b.solarOutput.toFixed(3),
          b.demand.toFixed(3),
          b.battery.soc.toFixed(3),
          socPct,
          b.battery.chargePower.toFixed(3),
          b.battery.dischargePower.toFixed(3),
          b.gridImport.toFixed(3),
          b.gridExport.toFixed(3),
          b.energySharedOut.toFixed(3),
          b.energySharedIn.toFixed(3),
          b.action,
          b.reward.toFixed(4),
          step.gridPrice.toFixed(4),
        ].join(','));
      }
    }

    return rows.join('\n');
  }, []);

  const config = engineRef.current.config;

  // Derive weather from the engine's actual cloud cover so the UI shows
  // exactly the weather the simulation is using. Real (Open-Meteo) data takes
  // priority for temperature and condition; the label notes the source.
  const weatherIsReal = useMemo(() => {
    if (!realWeather || cloudOverride !== null) return false;
    return lookupRealHour(realWeather, engineRef.current.currentAbsHour()) !== null;
  }, [realWeather, cloudOverride, currentStep]);

  const weather = useMemo<WeatherState>(() => {
    const hour = engineRef.current.currentHour;
    const cloudCover = engineRef.current.effectiveCloudCover();
    void currentStep; // refresh on step changes
    const base = getWeatherFromCloudCover(cloudCover, hour);
    if (!weatherIsReal || !realWeather) return base;
    const realHour = lookupRealHour(realWeather, engineRef.current.currentAbsHour());
    if (!realHour) return base;
    return {
      condition: realHour.condition,
      cloudCover,
      temperature: realHour.temperature,
      solarImpact: base.solarImpact,
      label: realHour.label,
    };
  }, [currentStep, cloudOverride, weatherIsReal, realWeather]);

  return useMemo(() => ({
    engine: engineRef.current,
    currentStep,
    isRunning,
    speed,
    mode,
    mpcReady,
    simTime,
    dayCount,
    config,
    weather,
    weatherIsReal,
    weatherLocation: weatherLocation ?? DEFAULT_LOCATION,
    setWeatherLocation,
    realWeather,
    cloudOverride,
    setCloudOverride,
    marlModel,
    modelVersions,
    refreshMarlModel,
    uploadMarlModel,
    activateMarlModel,
    start,
    pause,
    reset,
    setSpeed,
    setMode,
    updateConfig,
    stepOnce,
    runDemo,
    isDemoRunning,
    demoComplete,
    exportCSV,
    savedRuns,
    refreshSavedRuns,
  }), [currentStep, isRunning, speed, mode, mpcReady, simTime, dayCount, config, weather, weatherIsReal, weatherLocation, setWeatherLocation, realWeather, cloudOverride, setCloudOverride, marlModel, modelVersions, refreshMarlModel, uploadMarlModel, activateMarlModel, start, pause, reset, setSpeed, setMode, updateConfig, stepOnce, runDemo, isDemoRunning, demoComplete, exportCSV, savedRuns, refreshSavedRuns]);
}
