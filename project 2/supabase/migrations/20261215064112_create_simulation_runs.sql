/*
# Create simulation_runs table (single-tenant, no auth)

1. Plain-English explanation
This table stores saved energy-simulation runs for the EnergyHive app: each
saved run keeps the configuration used, headline metrics, and a compact
summary (hourly aggregates) so past runs can be listed, reopened, compared
and exported later. The app has no sign-in screen, so all access happens
with the anon key and the data is intentionally shared.

2. New Tables
- `simulation_runs`
  - `id` (uuid, primary key, auto-generated)
  - `label` (text, not null) — user-visible name, e.g. "MPC · Cloudy Day"
  - `mode` (text, not null) — policy used: baseline | marl | mpc
  - `run_type` (text, not null) — live | demo | comparison | scenario
  - `config` (jsonb, not null) — full SimulationConfig snapshot
  - `metrics` (jsonb, not null) — headline SimulationMetrics
  - `hourly_summary` (jsonb, not null) — aggregated per-hour steps for charts
  - `created_at` (timestamp, defaults to now)

3. Security
- Enable RLS on `simulation_runs`.
- Allow anon + authenticated full CRUD because the data is intentionally
  shared (single-tenant research app with no sign-in).

4. Important notes
- No user_id columns: the app has no authentication by design.
- jsonb used so the simulator's config/metrics types can evolve without
  destructive schema changes.
*/

CREATE TABLE IF NOT EXISTS simulation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('baseline', 'marl', 'mpc')),
  run_type text NOT NULL CHECK (run_type IN ('live', 'demo', 'comparison', 'scenario')),
  config jsonb NOT NULL,
  metrics jsonb NOT NULL,
  hourly_summary jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE simulation_runs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON simulation_runs TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_simulation_runs" ON simulation_runs;
CREATE POLICY "anon_select_simulation_runs" ON simulation_runs
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_simulation_runs" ON simulation_runs;
CREATE POLICY "anon_insert_simulation_runs" ON simulation_runs
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_simulation_runs" ON simulation_runs;
CREATE POLICY "anon_update_simulation_runs" ON simulation_runs
FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_simulation_runs" ON simulation_runs;
CREATE POLICY "anon_delete_simulation_runs" ON simulation_runs
FOR DELETE TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_simulation_runs_created_at
ON simulation_runs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_simulation_runs_run_type
ON simulation_runs (run_type);
