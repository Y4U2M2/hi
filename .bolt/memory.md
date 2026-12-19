# Project memory

## Product intent & audience

- Vite + React app simulating an energy microgrid with building types (office, hostel, data center) and MARL agents controlling battery/solar/grid decisions.
- Research/demo audience; key goal is being **research-defensible** — claims in docs must match what the code actually does.
- Direction: integrate real datasets (UCI ElectricityLoadDiagrams20112014 for demand; NREL NSRDB for solar) with synthetic curves kept only as fallback.

## Brand personality & voice

- Honesty and verifiability in documentation; no unsupported claims about data provenance. Any "Data Sources" section must be accurate to the code, with citations (UCI has a formal citation and permissive license; NREL data is public domain).

## Visual design & UX direction

- Data provenance surfaced in UI: small labels ("Real data · UCI 2011–2014" / "Built-in model") on relevant pages and in exports.
- Demand-curve editor gains a per-building source switch: Real UCI profile / Built-in curve / fully custom.

## Decisions, constraints & rationale

- **No external datasets are used yet.** All energy data is simulation-generated (hand-written 24h demand curves per building type; bell-curve solar with cloud model; tiered grid prices). Old README claims of UCI/NREL/Tamil Nadu sources were removed as inaccurate. Current synthetic curves were likely only *inspired* by those datasets.
- **Only live real-world input:** weather fetched at runtime for a user-selected city (free weather service, includes radiation). NREL data will complement it as the *typical yearly* solar profile — "average day" (NREL) + "right now" (live weather).
- **MARL trains without a dataset** — agents learn via simulation episodes; training notebook in `notebooks/` mirrors the app's engine exactly; trained policies stored in DB as model versions.
- **User decisions (locked in):**
  1. Chose the "reliable" option (per-building source switch rather than a simpler alternative).
  2. Approved the overall integration plan.
  3. **Real UCI demand profiles will be the default for ALL buildings once integrated** (not opt-in); synthetic remains automatic fallback if profile files missing.
- **Agreed integration plan (not yet implemented):**
  - One-time Python pipeline in the training notebook: downloads UCI 15-min load data (370 clients, 2011–2014 — matches sim's 15-min steps), selects representative clients matching each building type's daily shape (steady → data center, weekday-peaked → office, morning/evening-peaked → hostel), computes avg weekday/weekend 24h curves scaled to each building's configured peak. Downloads a full year of NREL NSRDB irradiance for the chosen location, distilled into a typical 24h solar-day curve plus monthly variation.
  - Outputs small JSON profile files committed to the app, stamped with source, date range, and citation.
  - Solar curve becomes location-aware (NREL-derived typical profile by latitude, modulated by live cloud cover).
  - Provenance tagging per simulation run (per-building source + solar source), saved in DB and exported with results.
  - Retrain MARL agents on real-profile environment → new model version, enabling synthetic-trained vs real-data-trained comparison on the existing comparison page.
  - Extend existing verification scripts: profiles load, scale correctly, flow identically through app and notebook; saved runs carry provenance; app builds cleanly.
  - README "Data Sources" section + research methodology note tied to SDG 7 framing.
- Known limitation (pre-integration): learned policies reflect idealized demand curves, not real loads.

## Open questions & assumptions

- NREL NSRDB download requires a free API key (user-registered); to be entered once in Colab and never stored in the project or repo. Awaiting confirmation.
- UCI "Tamil Nadu" dataset no longer available — plan is to skip it unless user supplies a specific source.
- Assumption: current synthetic curves were merely *inspired* by public datasets; no artifact of actual dataset loading found in the codebase.