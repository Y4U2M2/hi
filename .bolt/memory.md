# Project memory

## Product intent & audience

- Vite + React app simulating an energy microgrid: building types (office, hostel, data center, 11 total), MARL agents controlling battery/solar/grid decisions.
- Research/demo audience; key goal is **research-defensibility** — docs claims must match what the code does.
- Real datasets integrated: UCI ElectricityLoadDiagrams20112014 (15-min demand) as default for all buildings; ERA5 archive for location-aware solar (replaced NREL NSRDB plan — ERA5 is free, no API key needed). Synthetic curves only as automatic fallback.
- User has been given a full data-usage breakdown (UCI demand per building, ERA5 solar via Open-Meteo, live weather, MARL trains without a dataset) and confirmed: proceed with adding more solar cities.

## Brand personality & voice

- Honesty and verifiability; no unsupported provenance claims. README "Data Sources" section has citation table, methodology note, SDG 7 framing.

## Visual design & UX direction

- Provenance surfaced in UI: "Real data · UCI 2011–2014" / "Real data · ERA5 irradiation" badges on Live Simulation and comparison pages; provenance stamped into saved runs, comparisons, and exports.
- Demand editor per building has a "Demand Data Source" selector (Real UCI profile default, shown in green / Built-in curve / Custom). Chart previews the active source's curve; read-only unless Custom, which unlocks the drag editor and presets.

## Decisions, constraints & rationale

- **Real-data integration complete; typecheck and production build green. Next task (Build mode): extend solar coverage to more cities.**
- **Approved plan for new solar cities:** (1) add city coordinates (suggested: Delhi, Mumbai, Bengaluru, London, Berlin, New York, San Francisco, Dubai, Singapore, Sydney — user hasn't confirmed final list yet); (2) fetch 1 year hourly ERA5 per city, store typical-day + monthly curves in solar profiles file, use solar-only fetch mode to avoid re-downloading the 679MB demand file; (3) automatic nearest-profile matching to the weather city chosen in Settings (replacing Chennai-only fallback); (4) extend verification script to all cities, rebuild, update README Data Sources note.
- Per-building source switch implemented: type, engine precedence, provenance labels, editor UI. Saved runs/comparisons/exports stamp correct source per building (real/built-in/custom).
- Demand: UCI 15-min load data (370 clients, 2011–2014) matched to building types by daily-shape similarity (steady → data center, weekday-peaked → office, morning/evening-peaked → hostel), scaled to each type's configured peak; weekday/weekend 24h curves.
- Solar: ERA5 archive, month-by-month seasonal shape modulated by live cloud cover; currently Chennai coordinates only.
- MARL trains without a dataset (simulation episodes); Colab notebook mirrors the app's real-profile environment; trained policies stored in DB as model versions for synthetic- vs real-trained comparison. Retraining is optional; nothing required from user.
- Live runtime weather (Open-Meteo, free, user-selected city) is the only live real-world input.
- Verification script (`node scripts/run-verify-sim.mjs`) bundled with esbuild (Vite-only `import.meta.env` can't be polyfilled at runtime). It asserts: all 11 UCI profiles load, scaled curves peak exactly at configured capacity, engine demand matches real curve at tested hours (engine interpolates between hours — tests must account for that), ERA5 solar well-formed with daylight, provenance stamping correct.
- Two latent bugs fixed: missing import in saved-run code and missing descriptions in policy indicator.
- Earlier inaccurate README claims (UCI/NREL/Tamil Nadu as existing sources) removed.

## Open questions & assumptions

- **Awaiting user confirmation of the 10-city solar list** (or a different set, e.g. cities where the research audience is located) before switching to Build mode.
- User action item outside app: capture 16 checklist screenshots into `docs/screenshots/` for README gallery.
- Optional, awaiting user decision: run Colab notebook to produce a real-data-trained policy version.
- Clean console on fresh load was presumed fine (earlier warning suspected hot-reload artifact); not explicitly re-verified this pass.