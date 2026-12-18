import { Fragment, useState } from 'react';
import { Settings, Plus, Trash2, ChevronDown, ChevronUp, Battery, Sun } from 'lucide-react';
import type { BuildingConfig, BuildingType } from '@/types';
import { BUILDING_DEFAULTS, BUILDING_TYPES } from '@/simulation/config';
import { DemandCurveEditor } from '@/components/DemandCurveEditor';

/**
 * Shared building-configuration editor (count slider + expandable per-building rows).
 * Used by both the Settings page and the pre-launch setup screen so edits behave
 * identically in either place.
 */
export function BuildingConfigEditor({
  buildings,
  onChange,
  compact = false,
}: {
  buildings: BuildingConfig[];
  onChange: (buildings: BuildingConfig[]) => void;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);

  const updateBuildings = (next: BuildingConfig[]) => onChange(next);

  const updateBuilding = (id: string, patch: Partial<BuildingConfig>) => {
    updateBuildings(buildings.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const addBuilding = (type: BuildingType) => {
    const defaults = BUILDING_DEFAULTS;
    if (buildings.length >= 20) return;
    const nextIndex = buildings.length;
    const next = defaults[type];
    updateBuildings([
      ...buildings,
      {
        id: `BLD-${String(nextIndex + 1).padStart(2, '0')}`,
        name: next.name,
        type,
        solarCapacity: next.solarCapacity,
        batteryCapacity: next.batteryCapacity,
        agentLabel: `Agent ${String.fromCharCode(65 + nextIndex)}`,
      },
    ]);
  };

  const removeBuilding = (id: string) => {
    if (buildings.length <= 1) return;
    updateBuildings(
      buildings
        .filter((b) => b.id !== id)
        .map((b, index) => ({
          ...b,
          id: `BLD-${String(index + 1).padStart(2, '0')}`,
          agentLabel: `Agent ${String.fromCharCode(65 + index)}`,
        }))
    );
  };

  const setBuildingCount = (count: number) => {
    const current = buildings.length;
    if (count === current) return;
    if (count < current) {
      updateBuildings(buildings.slice(0, count));
      return;
    }
    const types = BUILDING_TYPES;
    const added = [...buildings];
    while (added.length < count) {
      const index = added.length;
      const type = types[index % types.length];
      const { name, solarCapacity, batteryCapacity } = BUILDING_DEFAULTS[type];
      added.push({ id: `BLD-${String(index + 1).padStart(2, '0')}`, name, type, solarCapacity, batteryCapacity, agentLabel: `Agent ${String.fromCharCode(65 + index)}` });
    }
    updateBuildings(added);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Settings className="w-4 h-4 text-violet-300" />
          <h3 className="text-sm font-medium text-white/90">Building Configuration</h3>
          <span className="text-xs text-white/45">({buildings.length} buildings)</span>
        </div>
        {!compact && <AddBuildingMenu onAdd={addBuilding} />}
      </div>
      <div className="mb-5 rounded-lg border border-violet-500/20 bg-violet-500/5 p-3">
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs text-white/80">Number of Buildings</label>
          <span className="text-sm font-semibold text-violet-200">{buildings.length}</span>
        </div>
        <input type="range" min="1" max="20" step="1" value={buildings.length} onChange={(event) => setBuildingCount(Number(event.target.value))} className="w-full accent-violet-400" />
        <p className="text-[10px] text-white/45 mt-2">Use the slider for quick changes, or edit individual buildings below. Click a building row to expand its demand schedule editor and advanced settings.</p>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-violet-500/10 pt-3">
          <div><p className="text-[10px] text-white/45">Solar capacity</p><p className="text-sm font-mono text-amber-300">{buildings.reduce((sum, b) => sum + b.solarCapacity, 0).toFixed(0)} kW</p></div>
          <div><p className="text-[10px] text-white/45">Battery capacity</p><p className="text-sm font-mono text-blue-300">{buildings.reduce((sum, b) => sum + b.batteryCapacity, 0).toFixed(0)} kWh</p></div>
          <div><p className="text-[10px] text-white/45">Active agents</p><p className="text-sm font-mono text-violet-200">{buildings.length}</p></div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-white/[0.1]">
            <th className="text-left py-2 px-3 text-xs text-white/45">ID</th>
            <th className="text-left py-2 px-3 text-xs text-white/45">Name</th>
            <th className="text-left py-2 px-3 text-xs text-white/45">Type</th>
            <th className="text-right py-2 px-3 text-xs text-white/45">Solar (kW)</th>
            <th className="text-right py-2 px-3 text-xs text-white/45">Battery (kWh)</th>
            <th className="text-left py-2 px-3 text-xs text-white/45">Agent</th>
            <th />
          </tr></thead>
          <tbody>
            {buildings.map((building) => (
              <Fragment key={building.id}>
                <tr className="border-b border-white/[0.04] cursor-pointer hover:bg-white/[0.03]" onClick={() => setExpanded(expanded === building.id ? null : building.id)}>
                  <td className="py-2 px-3 text-white/80 font-mono text-xs flex items-center gap-1.5">
                    {expanded === building.id ? <ChevronUp className="w-3 h-3 text-violet-300" /> : <ChevronDown className="w-3 h-3 text-white/30" />}
                    {building.id}
                  </td>
                  <td className="py-2 px-3"><input value={building.name} onChange={(e) => updateBuilding(building.id, { name: e.target.value })} className="w-28 bg-transparent text-white/80 border-b border-transparent focus:border-violet-400 focus:outline-none" /></td>
                  <td className="py-2 px-3"><select value={building.type} onChange={(e) => updateBuilding(building.id, { type: e.target.value as BuildingType })} className="bg-white/[0.05] text-white/80 text-xs rounded px-2 py-1">{BUILDING_TYPES.map((type) => <option key={type}>{type}</option>)}</select></td>
                  <td className="py-2 px-3 text-right"><input type="number" min="0" value={building.solarCapacity} onChange={(e) => updateBuilding(building.id, { solarCapacity: Number(e.target.value) })} className="w-16 bg-transparent text-right text-amber-300" /></td>
                  <td className="py-2 px-3 text-right"><input type="number" min="0" value={building.batteryCapacity} onChange={(e) => updateBuilding(building.id, { batteryCapacity: Number(e.target.value) })} className="w-16 bg-transparent text-right text-blue-300" /></td>
                  <td className="py-2 px-3 text-violet-200 text-xs">{building.agentLabel}</td>
                  <td className="py-2 px-3"><button onClick={(e) => { e.stopPropagation(); removeBuilding(building.id); }} disabled={buildings.length <= 1} className="p-1 text-white/45 hover:text-red-400 disabled:opacity-30"><Trash2 className="w-3.5 h-3.5" /></button></td>
                </tr>
                {expanded === building.id && (
                  <tr>
                    <td colSpan={7} className="py-0 px-3">
                      <DemandCurveEditor
                        building={building}
                        onChange={(patch) => updateBuilding(building.id, patch)}
                      />
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3 rounded-xl border border-white/[0.1] bg-black/50 p-4">
                        <div>
                          <div className="flex items-center gap-2 mb-3">
                            <Battery className="w-4 h-4 text-blue-400" />
                            <span className="text-xs font-medium text-white/90">Battery Tuning</span>
                          </div>
                          <div className="space-y-3">
                            <MiniSlider label="Max Charge Rate" value={building.battery?.maxChargeRate ?? 20} min={1} max={50} step={1} onChange={(v) => updateBuilding(building.id, { battery: { ...building.battery, maxChargeRate: v } })} format={(v) => `${v} kW`} />
                            <MiniSlider label="Max Discharge Rate" value={building.battery?.maxDischargeRate ?? 20} min={1} max={50} step={1} onChange={(v) => updateBuilding(building.id, { battery: { ...building.battery, maxDischargeRate: v } })} format={(v) => `${v} kW`} />
                            <MiniSlider label="Initial Charge Level" value={building.battery?.initialSocPercent ?? 20} min={0} max={100} step={5} onChange={(v) => updateBuilding(building.id, { battery: { ...building.battery, initialSocPercent: v } })} format={(v) => `${v}%`} />
                            <MiniSlider label="Battery Efficiency Override" value={building.battery?.efficiency ?? building.battery?.efficiency ?? 0.92} min={0.5} max={1} step={0.01} onChange={(v) => updateBuilding(building.id, { battery: { ...building.battery, efficiency: v } })} format={(v) => `${(v * 100).toFixed(0)}%`} />
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center gap-2 mb-3">
                            <Sun className="w-4 h-4 text-amber-400" />
                            <span className="text-xs font-medium text-white/90">Solar Orientation</span>
                          </div>
                          <div className="space-y-3">
                            <MiniSlider label="Panel Orientation Shift" value={building.solar?.orientationShift ?? 0} min={-3} max={3} step={0.5} onChange={(v) => updateBuilding(building.id, { solar: { orientationShift: v, degradationFactor: building.solar?.degradationFactor ?? 1 } })} format={(v) => v === 0 ? 'South (default)' : v < 0 ? `${v}h (east)` : `+${v}h (west)`} />
                            <MiniSlider label="Panel Degradation" value={building.solar?.degradationFactor ?? 1} min={0.5} max={1} step={0.05} onChange={(v) => updateBuilding(building.id, { solar: { orientationShift: building.solar?.orientationShift ?? 0, degradationFactor: v } })} format={(v) => `${(v * 100).toFixed(0)}%`} />
                          </div>
                          <div className="mt-3 p-3 rounded-lg bg-amber-500/5 border border-amber-500/15">
                            <p className="text-[10px] text-white/45 leading-relaxed">
                              <span className="text-amber-300">Orientation shift</span> moves the solar peak earlier (east-facing) or later (west-facing).
                              <span className="text-amber-300"> Degradation</span> simulates panel aging — older panels produce less power.
                            </p>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MiniSlider({ label, value, min, max, step, onChange, format }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string }) {
  return (
    <div>
      <div className="flex justify-between items-center mb-1"><label className="text-[11px] text-white/55">{label}</label><span className="text-[11px] text-violet-200 font-mono">{format(value)}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} className="w-full h-1.5 bg-white/[0.05] rounded-full appearance-none cursor-pointer accent-violet-400" />
    </div>
  );
}

function AddBuildingMenu({ onAdd }: { onAdd: (type: BuildingType) => void }) {
  const [open, setOpen] = useState(false);
  const types = BUILDING_TYPES;
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} className="flex items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-sm text-violet-200 hover:bg-violet-500/20"><Plus className="w-4 h-4" />Add Building</button>
      {open && <div className="absolute right-0 top-full z-20 mt-2 w-52 rounded-lg border border-white/[0.08] bg-black/60 p-2 shadow-xl">{types.map((type) => <button key={type} onClick={() => { onAdd(type); setOpen(false); }} className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-xs text-white/80 hover:bg-white/[0.05] hover:text-violet-200"><Plus className="w-3.5 h-3.5" />{type}</button>)}</div>}
    </div>
  );
}
