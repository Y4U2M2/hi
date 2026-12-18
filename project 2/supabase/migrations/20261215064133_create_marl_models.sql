/*
# MARL model registry table

1. New Tables
   - `marl_models`
     - `id` (uuid, primary key): version identifier.
     - `version` (integer, unique, not null): monotonically increasing version number, used for display and revert.
     - `label` (text, not null): human-readable name for this trained model version.
     - `weights` (jsonb, not null): the exported model file (format marl-energy-v2) with one policy per building type.
     - `building_types` (text[], not null): which building types this model covers.
     - `eval_summary` (jsonb, not null): training/evaluation summary shown in the UI (reward vs baseline, etc.).
     - `trained_steps` (integer): total environment steps used during training.
     - `active` (boolean, not null, default false): exactly one row should be active; the app loads the active version.
     - `created_at` (timestamptz, default now()).

2. Security
   - Enable RLS on `marl_models`.
   - This app is single-tenant with no sign-in (matches the existing `simulation_runs` / `saved_comparisons` pattern): everyone can read model versions and everyone can publish/revert. Policies are scoped TO anon + authenticated and use USING/WITH CHECK (true), which is intentional for a shared/public dataset.
   - Grants: SELECT, INSERT, UPDATE, DELETE to anon + authenticated (the upload screen publishes new versions and reverts by flipping the active flag, both writes).

3. Notes
   - The `version` column is populated by the app as (max existing version + 1); we use a unique constraint so concurrent uploads surface an error rather than silently duplicating.
   - The weights payload is a few hundred KB of JSON; no index needed beyond version/active lookups used by the app.
*/

CREATE TABLE IF NOT EXISTS marl_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version integer NOT NULL UNIQUE,
  label text NOT NULL,
  weights jsonb NOT NULL,
  building_types text[] NOT NULL DEFAULT '{}',
  eval_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  trained_steps integer,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE marl_models ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON marl_models TO anon, authenticated;

DROP POLICY IF EXISTS "marl_models_select" ON marl_models;
CREATE POLICY "marl_models_select" ON marl_models
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "marl_models_insert" ON marl_models;
CREATE POLICY "marl_models_insert" ON marl_models
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "marl_models_update" ON marl_models;
CREATE POLICY "marl_models_update" ON marl_models
FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "marl_models_delete" ON marl_models;
CREATE POLICY "marl_models_delete" ON marl_models
FOR DELETE TO anon, authenticated USING (true);
