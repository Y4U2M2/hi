# Project memory

## Product intent & audience

- Vite + React app simulating an energy microgrid: building types (office, hostel, data center, 11 total), MARL agents controlling battery/solar/grid decisions.
- Research/demo audience; key goal is **research-defensibility** — docs claims must match what the code does.
- Real datasets integrated: UCI ElectricityLoadDiagrams20112014 (15-min demand) as default for all buildings; ERA5 archive for location-aware solar (replaced NREL NSRDB plan — ERA5 is free, no API key needed). Synthetic curves remain only as automatic fallback.

## Brand personality & voice

- Honesty and verifiability; no unsupported provenance claims. README "Data Sources" section has citation table, methodology note, SDG 7 framing.

## Visual design & UX direction

- Provenance surfaced in UI: small "Real data · UCI 2011–2014" / "Real data · ERA5 irradiation" badges on Live Simulation and comparison pages; provenance stamped into saved runs, comparisons, and exports.
- Pending: per-building source switch in the demand editor (Real UCI profile default / Built-in curve / fully custom) — logic exists, UI control not yet added.

## Decisions, constraints & rationale

- **Integration implemented and build passes green** (status as of last turn, app left in Plan mode).
- Demand: UCI 15-min load data (370 clients, 2011–2014) matched to building types by daily-shape similarity (steady → data center, weekday-peaked → office, morning/evening-peaked → hostel), scaled to each building's configured peak; averaged into weekday/weekend 24h curves.
- Solar: ERA5 archive for selected weather location, month-by-month seasonal shape, modulated by live cloud cover.
- Real UCI profiles are the **default for ALL buildings** (user decision); synthetic is automatic fallback if profile files missing.
- MARL trains without a dataset (simulation episodes); Colab notebook regenerated to mirror the app's real-profile environment exactly; trained policies stored in DB as model versions, enabling synthetic-trained vs real-data-trained comparison.
- Live runtime weather (free service, user-selected city) remains the only live real-world input; ERA5 supplies typical yearly shape.
- Earlier inaccurate README claims (UCI/NREL/Tamil Nadu as existing sources) were removed; original synthetic curves were only *inspired* by public datasets.

## Open questions & assumptions

- Remaining work (in agreed plan, awaiting Build mode): per-building source switch UI; extend verification script (profiles load, scale correctly, flow identically through app and notebook, provenance in saved runs); confirm clean console on fresh load (earlier warning suspected hot-reload artifact).
- User action item outside app: capture 16 checklist screenshots into `docs/screenshots/` for README gallery.
- Optional offer pending user decision: Chennai-style solar profiles extended to more cities.
- App currently in Plan mode; implementation paused until user switches to Build mode.