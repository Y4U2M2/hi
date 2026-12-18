/*
# Create saved_comparisons table (single-tenant, no auth)

1. Plain-English explanation
Stores full three-way policy comparisons (Baseline vs MARL vs MPC) so users
can keep a history of 24-hour comparison results and review how results
change as configuration changes. The app has no sign-in, so all access uses
the anon key and data is intentionally shared.

2. New Tables
- `saved_comparisons`
  - `id` (uuid, primary key, auto-generated)
  - `label` (text, not null) — e.g. "Comparison · 2026-10-18 14:30"
  - `config` (jsonb, not null) — SimulationConfig used for all three runs
  - `baseline` (jsonb, not null) — SimulationMetrics for the baseline run
  - `marl` (jsonb, not null) — SimulationMetrics for the MARL run
  - `mpc` (jsonb, not null) — SimulationMetrics for the MPC run
  - `created_at` (timestamp, defaults to now)

3. Security
- Enable RLS on `saved_comparisons`.
- Grant and allow anon + authenticated full CRUD because the data is
  intentionally shared (single-tenant research app with no sign-in).
*/

CREATE TABLE IF NOT EXISTS saved_comparisons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  config jsonb NOT NULL,
  baseline jsonb NOT NULL,
  marl jsonb NOT NULL,
  mpc jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE saved_comparisons ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON saved_comparisons TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_saved_comparisons" ON saved_comparisons;
CREATE POLICY "anon_select_saved_comparisons" ON saved_comparisons
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_saved_comparisons" ON saved_comparisons;
CREATE POLICY "anon_insert_saved_comparisons" ON saved_comparisons
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_saved_comparisons" ON saved_comparisons
;
CREATE POLICY "anon_update_saved_comparisons" ON saved_comparisons
FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_saved_comparisons" ON saved_comparisons;
CREATE POLICY "anon_delete_saved_comparisons" ON saved_comparisons
FOR DELETE TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_saved_comparisons_created_at
ON saved_comparisons (created_at DESC);
