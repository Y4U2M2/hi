# Project memory

## Product intent & audience

- Vite + React app simulating an energy microgrid with building types (office, hostel, data center) and MARL agents controlling battery/solar/grid decisions.
- Research/demo audience; key goal is being **research-defensible** — claims in docs must match what the code actually does.
- Agreed direction: integrate real datasets (UCI ElectricityLoadDiagrams20112014 for demand; NREL NSRDB for solar irradiance) so the simulation moves beyond synthetic curves.

## Brand personality & voice

- Honesty and verifiability in documentation; no unsupported claims about data provenance. Any "Data Sources" section must be accurate to the code.

## Visual design & UX direction

- Data provenance surfaced in UI: small "data source" labels (real vs synthetic) on relevant pages and in exports.
- Demand-curve editor to be extended with per-building choice of demand source (built-in curve vs real-data profile).

## Decisions, constraints & rationale

- **No external datasets are currently used.** All energy data is simulation-generated (hand-written 24h demand curves per building type; bell-curve solar with cloud model; tiered grid prices). Old README claims of UCI/NREL/Tamil Nadu sources were removed as inaccurate.
- **Only live real-world input:** weather fetched for a user-selected city from an online API at runtime.
- **MARL trains without a dataset** — agents learn via episodes in simulation; training notebook in `notebooks/`, trained policies stored in database as model versions.
- **Planned real-data integration (agreed plan, not yet implemented):**
  - One-time Python pipeline (in training notebook) downloads UCI 15-min load data (370 clients, 2011–2014 — matches sim's 15-min steps) and NREL NSRDB irradiance; outputs small JSON profile files committed to the app with source tags and citations.
  - App loads JSON profiles alongside synthetic curves; synthetic stays default fallback for reproducibility (per-building opt-in vs global default still open).
  - Provenance tagging per simulation run in DB; exported with results.
  - Retrain MARL agents on real profiles → new model version, enabling synthetic-trained vs real-data-trained comparison.
  - README "Data Sources" + research methodology note tying into SDG 7 framing.
- Known limitation of current sim: learned policies reflect idealized demand curves, not real loads.

## Open questions & assumptions

- Default behavior once real data lands: real profiles as default for all buildings, or opt-in per building?
- NREL NSRDB download requires a free API key (user-registered); awaiting confirmation. Key must live outside the repo.
- UCI "Tamil Nadu" dataset no longer available — plan is to skip it unless user supplies a specific source.
- Assumption: current synthetic curves were merely *inspired* by those public datasets; no artifact of actual dataset loading found in the codebase.