# Project memory

## Product intent & audience

- Vite + React app simulating an energy microgrid: 11 building types, MARL agents controlling battery/solar/grid decisions.
- Research/demo audience; key goal is **research-defensibility** — docs claims must match what the code does.
- Real datasets: UCI ElectricityLoadDiagrams20112014 (15-min demand) as default for all buildings; ERA5 archive for location-aware solar. Synthetic curves only as automatic fallback.
- User confirmed full data-usage breakdown and approved the solar-expansion plan; implementation completed this pass.

## Brand personality & voice

- Honesty and verifiability; no unsupported provenance claims. README "Data Sources" section has citation table, methodology note, SDG 7 framing.

## Visual design & UX direction

- Provenance badges in UI: "Real data · UCI 2011–2014" / "Real data · ERA5 irradiation" on Live Simulation and comparison pages; provenance stamped into saved runs, comparisons, and exports.
- Demand editor per building has a "Demand Data Source" selector (Real UCI profile default, green / Built-in curve / Custom). Chart previews the active source; read-only unless Custom, which unlocks drag editor and presets.

## Decisions, constraints & rationale

- **Solar expansion complete:** coverage grew from Chennai-only to 112 locations — all major Indian cities (every metro, all state/UT capitals incl. Srinagar, Leh, Shillong, Gangtok, Port Blair, Kavaratti; hubs like Pune, Kochi, Nagpur, Bhubaneswar; research centers Kharagpur, Roorkee) plus 7 international hubs (London, Berlin, New York, San Francisco, Dubai, Singapore, Sydney).
- Weather-city selection in Settings now auto-matches the nearest covered city's measured solar profile (replaced Chennai-only fallback).
- Solar-only ERA5 fetch mode with incremental merge used so the large demand file wasn't re-downloaded; data file stays lean (~569 KB).
- Verification script passed on all 112 locations; typecheck and production build green; README Data Sources updated to state coverage accurately.
- Per-building source switch implemented: engine precedence, provenance labels, editor UI; correct per-building source stamped into saved runs/comparisons/exports.
- Demand: UCI 15-min load data matched to building types by daily-shape similarity (steady → data center, weekday-peaked → office, morning/evening-peaked → hostel), scaled to configured peak; weekday/weekend 24h curves.
- Solar: ERA5 month-by-month seasonal shape modulated by live cloud cover.
- MARL trains without a dataset (simulation episodes); Colab notebook mirrors the app's real-profile environment; trained policies stored in DB as model versions for synthetic- vs real-trained comparison. Retraining optional.
- Live runtime weather (Open-Meteo, free, user-selected city) is the only live real-world input.
- Verification script (`node scripts/run-verify-sim.mjs`) bundled with esbuild (Vite-only `import.meta.env` can't be polyfilled at runtime). It asserts: all UCI profiles load, scaled curves peak exactly at configured capacity, engine demand matches real curve at tested hours (engine interpolates between hours — tests must account for that), ERA5 solar well-formed with daylight, provenance stamping correct.
- Earlier latent bugs fixed: missing import in saved-run code, missing descriptions in policy indicator; inaccurate README claims removed.

## Open questions & assumptions

- User action item outside app: capture 16 checklist screenshots into `docs/screenshots/` for README gallery.
- Optional, awaiting user decision: run Colab notebook to produce a real-data-trained policy version and upload on Training page.
- Clean console on fresh load was presumed fine (earlier warning suspected hot-reload artifact); not explicitly re-verified.