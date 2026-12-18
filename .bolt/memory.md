# Project memory

## Product intent & audience

- "EnergyHive" — energy simulation/optimization app: users run energy simulations, compare strategies (Baseline vs MARL vs MPC), and manage trained agent models.
- No user authentication — data is intentionally shared across all users of an app instance.
- Onboarding/support matters: users are expected to set up and run the project themselves (local dev + own database).

## Brand personality & voice

- Not yet inferred beyond the app name "EnergyHive".

## Visual design & UX direction

- Includes hourly chart visualizations of simulation metrics (implied by stored hourly chart data).
- Comparison views present Baseline vs MARL vs MPC results side by side (implied by saved comparison structure).

## Decisions, constraints & rationale

- Stack: Vite + React; npm scripts: `npm install`, `npm run dev` (localhost:5173), `npm run build`, `npm run preview`.
- Database is Supabase; each person/deployment supplies their own database via a `.env` file (not committed) with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Only the anon public key is used in the app — never commit real values.
- Schema: three tables, all with RLS enabled allowing app read/write:
  - `simulation_runs` — saved simulation configuration, metrics, and hourly chart data.
  - `saved_comparisons` — full Baseline vs MARL vs MPC comparison results.
  - `marl_models` — version history of trained agent models with an "active" flag for published version.
- Setup for a fresh copy: apply the five existing SQL files from `supabase/migrations` via the Supabase SQL editor, in filename order (they build on each other).
- Save/load, run persistence, and agent model publish/revert flows persist across reloads; previously they failed silently due to empty database.
- Production build verified passing; dependencies installed.

## Open questions & assumptions

- Audience, branding, and design language not yet established in memory.
- Assumption: shared (unauthenticated) data model is intentional; confirm if multi-user isolation is ever required.
- Assumption: each user creates their own free Supabase project; no central/hosted database is provided.