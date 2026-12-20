# Project memory

## Product intent & audience

- Vite + React app simulating an energy microgrid: 11 building types, MARL agents controlling battery/solar/grid decisions.
- Research/demo audience; key goal is **research-defensibility** — docs claims must match what the code does.
- Real datasets: UCI ElectricityLoadDiagrams20112014 (15-min demand) as default for all buildings; ERA5 archive for location-aware solar. Synthetic curves only as automatic fallback.
- Now hosts trained MARL model versions: user uploads exported `marl_model.json` on the Training page; app loads and runs it as active policy.

## Brand personality & voice

- Honesty and verifiability; no unsupported provenance or performance claims. README "Data Sources" section has citation table, methodology note, SDG 7 framing.

## Visual design & UX direction

- Provenance badges in UI: "Real data · UCI 2011–2014" / "Real data · ERA5 irradiation" on Live Simulation and comparison pages; provenance stamped into saved runs, comparisons, and exports.
- Demand editor per building has a "Demand Data Source" selector (Real UCI profile default, green / Built-in curve / Custom). Chart previews active source; read-only unless Custom, which unlocks drag editor and presets.

## Decisions, constraints & rationale

- **Solar expansion complete:** coverage grew from Chennai-only to 112 locations — all major Indian cities (every metro, state/UT capitals incl. Srinagar, Leh, Shillong, Gangtok, Port Blair, Kavaratti; hubs; research centers Kharagpur, Roorkee) plus 7 international hubs (London, Berlin, New York, San Francisco, Dubai, Singapore, Sydney). Settings weather-city auto-matches nearest covered city's ERA5 profile.
- Solar-only ERA5 fetch with incremental merge kept data file lean (~569 KB); demand file not re-downloaded.
- Demand: UCI 15-min load matched to building types by daily-shape similarity, scaled to configured peak; weekday/weekend 24h curves. Solar: ERA5 seasonal shape modulated by live cloud cover (`1 - 0.7*cloud`).
- **MARL v5 runtime ("marl-energy-v3" model format):** 15 observations (12 original + hours-to-peak, cloud, remaining-solar fraction). Price-aware base rules (off-peak grid charge, peak discharge, SOC reserves per time block) + learned residual on battery/export/share actions. Battery kW = tanh(a0)·20 kW; max price 0.28 $/kWh for normalization; price tiers off-peak (<6h), peak (17–21h), normal otherwise.
- Old v2 models (12 obs) are incompatible; v5 runtime rejects wrong `obsDim` with a clear retrain message. Runtime supports both `price-aware` and `legacy` base-rules types.
- Known integration gap: app's copy of the runtime computed the remaining-solar observation from the old bell curve instead of the model's `remainingSolar` table (96 quarter-hour values from the training notebook's irradiance curve) — a training-vs-runtime mismatch to fix by threading the model's table into the engine. Repo training script/notebook still v4 (12 obs) and need syncing to v5 via the existing converter.
- Latest training result: new model beat old champion ~7% reward, 41% lower controllable losses, equal grid cost; notebook auto-selected the "rules only" candidate as the safe choice; a "rules + net" variant scored slightly higher reward at ~$3.80 more grid cost (user asked to decide whether to also export it for comparison).
- MARL trains without a dataset (simulation episodes); Colab notebook mirrors the app's real-profile environment; trained policies stored in DB as model versions for synthetic- vs real-trained comparison.
- Verification script (`node scripts/run-verify-sim.mjs`) bundled with esbuild (Vite-only `import.meta.env` can't be polyfilled at runtime). Asserts: UCI profiles load, scaled curves peak at configured capacity, engine demand matches real curve (engine interpolates between hours — tests must account for that), ERA5 solar well-formed with daylight, provenance stamping correct; to be extended with a v3-model check (15 obs, base rules, zero-residual fallback).
- Earlier fixes: missing import in saved-run code, missing descriptions in policy indicator, inaccurate README claims removed.

## Open questions & assumptions

- User decision pending: keep notebook's automatic safe "rules only" export, or also export the best "rules + net" variant as a separate model version for in-app comparison.
- User action item outside app: capture 16 checklist screenshots into `docs/screenshots/` for README gallery.
- Optional, awaiting user decision: run Colab notebook to produce a real-data-trained policy version and upload on Training page.
- Clean console on fresh load was presumed fine (earlier warning suspected hot-reload artifact); not explicitly re-verified.