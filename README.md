<div align="center">

# EnergyHive Research Studio

**A research-grade simulation studio for solar-powered building clusters, coordinated by multi-agent AI.**

[![React](https://img.shields.io/badge/React-18-0d1117?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-0d1117?style=flat-square&logo=typescript&logoColor=3178C6)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-5-0d1117?style=flat-square&logo=vite&logoColor=646CFF)](https://vitejs.dev)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres-0d1117?style=flat-square&logo=supabase&logoColor=3ECF8E)](https://supabase.com)
[![License](https://img.shields.io/badge/License-MIT-0d1117?style=flat-square)](LICENSE)

[Features](#features) · [Architecture](#architecture) · [Getting Started](#getting-started) · [Screenshots](#screenshots) · [Troubleshooting](#troubleshooting)

</div>

---

EnergyHive simulates a campus-scale microgrid in which every building (offices, libraries, laboratories, hostels) is an **autonomous agent** with its own solar array and battery. Agents decide in real time whether to consume solar, charge or discharge their battery, trade energy with neighbours, or draw from the grid, while a coordination layer learns to minimize cost, maximize renewable utilization, and flatten peak demand.

Built as an open research instrument for **SDG 7: Affordable and Clean Energy**. Every decision every agent makes is explainable, inspectable, and exportable.

---

## Features

### Simulation Core

| | |
|---|---|
| **Live Energy Simulation** | Real-time simulation stepping in 15-minute intervals across a 24-hour cycle at 0.5x to 10x speed. Watch every building's solar output, battery state of charge, and grid interaction update live. |
| **Three Control Policies** | Compare **Baseline** (rule-based scheduling), **MARL** (multi-agent reinforcement learning with a per-building-type policy network), and **MPC** (model-predictive control solving a rolling optimization) head-to-head on identical conditions. Switch policy at any time from the top bar. |
| **11 Building Types** | Commercial Office, Academic Building, Library, Residential/Hostel, Research Laboratory, Data Center, Gymnasium, Cafeteria, Workshop, Parking Garage, and Mixed Use, each with realistic demand curves. |
| **Per-Building Configuration** | Edit any building's 24-hour demand schedule (weekday and weekend profiles), solar orientation and degradation, and battery charge/discharge limits. |
| **24-Hour Demonstration** | One click runs a full-day, three-policy comparison and routes you to the results. |

### Intelligence Layer

| | |
|---|---|
| **Energy Forecasting** | Per-building hourly forecasts of solar generation, demand, and grid price with tier bands (off-peak, normal, peak). |
| **Weather Impact** | Select a real-world city and pull live conditions and a 24-hour forecast from Open-Meteo. Cloud cover and temperature feed directly into the solar model, with automatic fallback to simulated weather when offline. |
| **Anomaly Detection** | Streaming detection of demand spikes, solar drops, abnormal battery drain, and grid-overload risk, with severity and expected-vs-actual deltas. |
| **Carbon Intelligence** | Tracks cumulative CO2 emissions, avoided emissions, net carbon balance, and renewable share against a configurable grid emission factor. |
| **What-If Scenario Lab** | Replay the same day under parallel scenarios (3x cloud cover, 50% demand surge, doubled tariffs) and compare outcomes side by side. |

### Insights and Market

| | |
|---|---|
| **Agent Leaderboard** | Ranks every building agent on reward, solar utilization, sharing contribution, and cost. |
| **P2P Energy Marketplace** | Peer-to-peer energy transfers between buildings with a shared-energy limit and transaction log. |
| **Energy Flow Map** | Two live views of who is sending energy to whom: a schematic map and an orbital network. |
| **Analytics and Export** | Deep-dive charts on every metric, plus CSV, JSON, and report export of run data. |
| **Saved Runs and Comparisons** | Persist any run or three-way comparison to the database and reopen it later. |

---

## Architecture

```text
┌───────────────────────────────────────────────────────────────────┐
│                        BROWSER (React SPA)                        │
│                                                                   │
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────┐ ┌─────────────┐  │
│  │  Dashboard  │ │     Live    │ │    Agent    │ │  Scenario & │  │
│  │ & Analytics │ │  Simulation │ │    Pages    │ │ Market Pages│  │
│  └─────────────┘ └─────────────┘ └─────────────┘ └─────────────┘  │
│         ▲               ▲               ▲               ▲         │
│         │               │               │               │         │
│  ┌──────┴───────────────┴───────────────┴───────────────┴──────┐  │
│  │                SIMULATION ENGINE (TypeScript)               │  │
│  │  - 15-min timesteps, physics-informed solar and demand      │  │
│  │  - Baseline rules | MARL policy nets | MPC optimizer        │  │
│  │  - Anomaly detection | forecasting | reward engine          │  │
│  └──────────────────────────────┬──────────────────────────────┘  │
└─────────────────────────────────┬─────────────────────────────────┘
                                  │  Supabase JS client (anon key)
┌─────────────────────────────────┴─────────────────────────────────┐
│                     SUPABASE (Postgres + RLS)                     │
│                                                                   │
│  ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐   │
│  │ simulation_runs  │ │saved_comparisons │ │   marl_models    │   │
│  │  runs + metrics  │ │baseline/MARL/MPC │ │    versioned     │   │
│  │ + hourly summary │ │three-way results │ │   model files    │   │
│  └──────────────────┘ └──────────────────┘ └──────────────────┘   │
└───────────────────────────────────────────────────────────────────┘
```

| Layer | Technology | Responsibility |
|---|---|---|
| UI | React 18 + Tailwind CSS | 15 dashboard pages, dark research-studio aesthetic, animated charts (Recharts) |
| Logic | TypeScript | Deterministic simulation engine, three control policies, forecasting, anomaly detection |
| Optimization | HiGHS (WASM) | Linear programming for the model-predictive control policy, running fully in the browser |
| Weather | Open-Meteo | Real cloud cover and temperature for any city, with offline fallback |
| Persistence | Supabase (Postgres) | Saved runs, saved comparisons, and versioned MARL model registry, with row-level security |

---

## Data Sources

The simulation runs on **real-world data by default**, and every saved run records which data sources produced it.

| Data | Source | Used for | License / Citation |
|---|---|---|---|
| Building demand | [UCI ElectricityLoadDiagrams20112014](https://archive.ics.uci.edu/dataset/321/electricityloaddiagrams20112014) — 370 clients, 15-minute kW readings, 2011–2014 | 24-hour weekday/weekend demand curves per building type (default for all buildings) | Trindade, A. (2015). *ElectricityLoadDiagrams20112014* [Dataset]. UCI Machine Learning Repository. https://doi.org/10.24432/C58C86 |
| Solar irradiance | [ERA5 archive](https://cds.climate.copernicus.eu) via Open-Meteo — hourly global horizontal irradiance for a full year, at 112 locations (all major Indian cities plus global hubs) | Typical daily solar curve and month-by-month seasonal shape, matched to the selected location | CC BY 4.0 — Hersbach et al. (2023), ERA5, ECMWF |
| Live weather | [Open-Meteo](https://open-meteo.com) — real-time cloud cover, temperature, radiation | Real-time modulation of the solar curve for the selected city | CC BY 4.0 |

**Methodology.** Real 15-minute client load profiles from the UCI dataset are averaged into 24-hour weekday and weekend curves, then normalized to each building type's configured peak so capacities remain comparable. Representative clients are selected by cosine similarity between their normalized daily shape and each building type's canonical usage pattern (office, hostel, data center, and so on). The solar curve is the ERA5 typical-year irradiance for the selected location, normalized to a 0–1 factor and modulated by live measured cloud cover. MARL agents are trained by reinforcement learning on episodes of this environment — no dataset is used for training; the real profiles shape the environment the agents learn in. Built-in mathematical curves remain available as a fallback and can be selected per building in the demand editor.

**Regenerating profiles.** The pipeline lives in [`scripts/data-pipeline/generate-profiles.ts`](scripts/data-pipeline/generate-profiles.ts) and writes the JSON files in [`src/simulation/data/`](src/simulation/data). Run it to refresh data or add locations.

### Training data scope

The [Colab training notebook](notebooks/marl_training_colab.ipynb) uses the **same real profiles the app runs on**, with a defined scope that should be kept in mind when comparing results:

- **Solar:** the notebook reads the **first location in `solar-profiles.json` (Chennai)** and its `typicalDay` curve — the year-average irradiance shape. The app's live simulation uses the same ERA5 location data but selects the **month-by-month** seasonal curve for the current month, so trained-policy and champion numbers are directly comparable through the acceptance harness (which pins the engine to the typical-day curve), while a live run in a different month or city will drift by design.
- **Demand:** the notebook trains on the **weekday curves only** — matching the app's default, where weekend simulation is off.
- **Upload requirement:** before running the notebook in Colab, upload **both `demand-profiles.json` and `solar-profiles.json`** (from `src/simulation/data/`) next to the notebook — the training environment loads them and stops with an error if they are missing.

The optional final notebook cell exports the **"rules + net, λ=1.0"** candidate by default (`PICK_LAM = 1.0`, `PICK_KIND = 'net'`); the automatic safe pick (best reward at no extra grid cost) remains the default export in the main export cell. Performance numbers are always read from the exported model file's own `eval` block — nothing is hardcoded in the app.

---

## Getting Started

### Prerequisites

- **Node.js 18+**: [download the LTS build](https://nodejs.org) (check with `node -v`)
- A free [Supabase](https://supabase.com) account, used for the database

### 1. Install dependencies

```bash
git clone <your-repo-url>
cd <project-folder>
npm install
```

### 2. Create your Supabase database

1. Sign in at [supabase.com](https://supabase.com) and click **New project** (the free tier is plenty).
2. When the project is ready, open **Project Settings > API** and copy two values:
   - **Project URL**, which looks like `https://abcd1234.supabase.co`
   - **anon public key**, the long key labelled `anon`
3. In the project root, create a file named exactly **`.env`** and paste:

   ```env
   VITE_SUPABASE_URL=https://abcd1234.supabase.co
   VITE_SUPABASE_ANON_KEY=your-long-anon-key-here
   ```

### 3. Create the tables

The schema lives in five ordered SQL files under [`supabase/migrations`](supabase/migrations).

1. Open your Supabase dashboard and go to **SQL Editor**.
2. For each file, in filename order (the leading timestamp defines the order), copy the full contents, paste into the editor, and click **Run**.
3. When finished, **Table Editor** should show three tables: `simulation_runs`, `saved_comparisons`, `marl_models`.

### 4. Run the app

```bash
npm run dev
```

Open the printed URL (typically `http://localhost:5173`) and press **Launch Simulation**. Saved runs, comparisons, and published model versions persist to your Supabase project.

### 5. Production build (optional)

```bash
npm run build     # outputs an optimized bundle to dist/
npm run preview   # serves the built bundle locally
```

---

## Screenshots

### Overview

**Landing Page**

<img width="100%" alt="Landing Page" src="https://github.com/user-attachments/assets/04eaa1cd-62d9-4a2a-bb31-5458b9a9d2b9" />

**Overview Dashboard**

<img width="100%" alt="Overview Dashboard" src="https://github.com/user-attachments/assets/1f6c4675-6c34-460a-80f1-080c9f8805ea" />

### Energy Flow

**Schematic View**

<img width="100%" alt="Schematic View" src="https://github.com/user-attachments/assets/3e745f56-0157-4928-bdee-3473eef08c26" />

**Orbital Network View**

<img width="100%" alt="Orbital Network View" src="https://github.com/user-attachments/assets/4ae964c5-273b-472c-b850-0cc95493cd68" />

### Agents and Optimization

**AI Agents**

<img width="100%" alt="AI Agents" src="https://github.com/user-attachments/assets/13c92763-6fcc-43a6-a64d-ae1623f86593" />

**Baseline vs MARL vs MPC**

<img width="100%" alt="Baseline vs MARL vs MPC" src="https://github.com/user-attachments/assets/948b2ac0-fe7a-4148-b83e-2f88484d6e54" />

**Carbon Intelligence**

<img width="100%" alt="Carbon Intelligence" src="https://github.com/user-attachments/assets/7ea224b9-76da-4a3c-bf56-9c63db07594c" />

### Prediction

**Energy Forecasting**

<img width="100%" alt="Energy Forecasting" src="https://github.com/user-attachments/assets/fc064929-bd1d-474c-b9a7-b5a11f0a3391" />

**Weather Impact**

<img width="100%" alt="Weather Impact" src="https://github.com/user-attachments/assets/a14b05ca-8973-4621-a76d-0d25ae192da2" />

### Settings

**Simulation Configuration**

<img width="100%" alt="Simulation Configuration" src="https://github.com/user-attachments/assets/bc8c1fa4-999b-4147-9f20-862df838e17d" />

**Battery, Tariff and Variability Parameters**

<img width="100%" alt="Battery, Tariff and Variability Parameters" src="https://github.com/user-attachments/assets/48a6955d-60f1-4cce-ab39-eda29ff4f328" />

**CO2 Factor and Reward Function Weights**

<img width="100%" alt="CO2 Factor and Reward Function Weights" src="https://github.com/user-attachments/assets/ba942fd9-86cb-461e-983a-1c2cc7978714" />

**Building Configuration**

<img width="100%" alt="Building Configuration" src="https://github.com/user-attachments/assets/d051c352-14ac-428e-aa19-a2d520652c6f" />

---

## Project Structure

```text
├── src/
│   ├── agents/            # Control policies: MARL model, MPC optimizer, baseline rules
│   ├── components/        # Reusable UI: charts, editors, map, toasts, sliders
│   ├── hooks/             # useSimulation: app-wide simulation state
│   ├── lib/               # Supabase client, persistence helpers, export utilities
│   ├── pages/             # The 15 dashboard pages
│   ├── simulation/        # Engine, weather, forecasting, anomalies, marketplace, scenarios
│   ├── types/             # Shared domain types
│   └── App.tsx            # Layout, routing, simulation lifecycle
├── notebooks/             # Colab notebook + source for offline MARL training
├── scripts/               # Verification and diagnostic scripts
└── supabase/migrations/   # Ordered database schema files (run in Supabase SQL editor)
```

---

## Usage Tips

- **First visit:** press *Launch Simulation*, then use **Run 24-Hour Demonstration** on the dashboard. It plays a full day under all three policies and opens the comparison page.
- **Switch policies live:** use the Baseline / MARL / MPC toggle and the 0.5x to 10x speed control in the top bar at any time.
- **Change the world:** open **Settings** to edit building count, demand curves, tariffs, battery limits, and the reward weights the agents optimize for.
- **Train and publish models:** the **MARL Training** page accepts model files produced by the notebook in [`notebooks/`](notebooks) and publishes them as new versions in the model registry. You can revert to any previous version at any time.
- **Real weather:** in **Settings > Real Weather Location**, search any city to pull live Open-Meteo conditions into the simulation, then review their effect on the **Weather Impact** page.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Blank page after `npm run dev` | Dependencies not installed, or Node below v18 | Re-run `npm install`; verify `node -v` is 18+ |
| "Failed to save run" / data doesn't persist | Missing or wrong `.env` values | Re-check `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then restart the dev server |
| Tables don't exist error | Migration files not yet run | Complete step 3 above, in order |
| `permission denied` in the app | RLS grants missing | Re-run the migration files exactly as provided; each includes its grants |
| Saved run list is empty | Connected to a different Supabase project than before | Data lives per project; verify the URL in `.env` |
| Weather shows simulated data | Offline, or Open-Meteo unreachable | Check your connection; the app falls back to simulated weather automatically |

---

<div align="center">

**Built for SDG 7 research: affordable and clean energy for all.**

</div>
