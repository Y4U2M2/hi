# Project memory

## Product intent & audience

- Energy simulation/optimization app: users run energy simulations, compare strategies (Baseline vs MARL vs MPC), and manage trained agent models.
- No user authentication — data is intentionally shared across all users of the app instance.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Includes hourly chart visualizations of simulation metrics (implied by stored hourly chart data).
- Comparison views present Baseline vs MARL vs MPC results side by side (implied by saved comparison structure).

## Decisions, constraints & rationale

- Database (Supabase-style) consists of three tables, all with row-level security enabled allowing app read/write:
  - `simulation_runs` — saved simulation configuration, metrics, and hourly chart data.
  - `saved_comparisons` — full Baseline vs MARL vs MPC comparison results.
  - `marl_models` — version history of trained agent models with an "active" flag for published version.
- App code was pre-wired to these tables; setup consisted of applying five existing migrations (in order) rather than writing new schema.
- Save/load, run persistence, and agent model publish/revert flows now persist across reloads; previously they failed silently due to empty database.
- Production build verified passing; dependencies installed.

## Open questions & assumptions

- Audience, branding, and design language not yet established in memory.
- Assumption: shared (unauthenticated) data model is intentional per app design; confirm if multi-user isolation is ever required.