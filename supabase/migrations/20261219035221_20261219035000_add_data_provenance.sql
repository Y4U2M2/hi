/*
# Add data provenance columns to simulation_runs and saved_comparisons

1. Plain-English explanation
The simulation now runs on real-world data by default: household and business
electricity load curves from the UCI ElectricityLoadDiagrams20112014 dataset
drive building demand, and typical yearly irradiance from the ERA5 archive
drives the solar curve. To keep every saved result traceable, each saved run
and comparison now records which data sources were active when it was
produced (per-building demand sources plus the solar source). If a run was
made with custom per-building schedules or the built-in fallback curves, that
is recorded too — nothing about provenance is assumed.

2. Modified Tables
- `simulation_runs`: add `data_sources` (jsonb, nullable) — e.g.
  { demand: { "BLD-01": "uci-eld-2011-2014", ... }, solar: "era5-irradiance",
  location: "Chennai, India" }.
- `saved_comparisons`: same `data_sources` column.
- Nullable: rows saved before this change simply have no provenance, which is
  accurate — their data source is unknown/synthetic.

3. Security
- No policy changes; the existing table-level grants already cover new
  columns for SELECT/INSERT. RLS unchanged.

4. Important notes
- Labels come from src/simulation/realData.ts DATA_PROVENANCE keys, kept
  stable so analytics can group by source.
*/

ALTER TABLE simulation_runs ADD COLUMN IF NOT EXISTS data_sources jsonb;
ALTER TABLE saved_comparisons ADD COLUMN IF NOT EXISTS data_sources jsonb;