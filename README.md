<div align="center">

<img src="docs/screenshots/landing.png" alt="EnergyHive Research Studio" width="100%"/>
<!-- Hero image: save a wide capture of the landing page as docs/screenshots/landing.png -->

# ⚡ EnergyHive Research Studio

**A research-grade simulation studio for solar-powered building clusters, coordinated by multi-agent AI.**

[![React](https://img.shields.io/badge/React-18-0d1117?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-0d1117?style=flat-square&logo=typescript&logoColor=3178C6)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-5-0d1117?style=flat-square&logo=vite&logoColor=646CFF)](https://vitejs.dev)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres-0d1117?style=flat-square&logo=supabase&logoColor=3ECF8E)](https://supabase.com)
[![License](https://img.shields.io/badge/License-MIT-0d1117?style=flat-square)](LICENSE)

[Features](#-features) · [Architecture](#-architecture) · [Getting Started](#-getting-started) · [Screenshots](#-screenshots) · [Troubleshooting](#-troubleshooting)

</div>

---

EnergyHive simulates a campus-scale microgrid where every building — offices, libraries, laboratories, data centers — is an **autonomous agent** with its own solar array and battery. Agents decide in real time whether to consume solar, charge or discharge their battery, trade energy with neighbours, or draw from the grid, while a coordination layer learns to minimize cost, maximize renewable utilization, and flatten peak demand.

Built as an open research instrument for **SDG 7 — Affordable and Clean Energy**: every decision every agent makes is explainable, inspectable, and exportable.

---

## ✨ Features

### 🖥️ Simulation Core

| | |
|---|---|
| **Live Energy Simulation** | Real-time simulation stepping in 15-minute intervals across a 24-hour cycle — watch every building's solar output, battery state of charge, and grid interaction update live. |
| **Three Control Policies** | Compare **Baseline** (rule-based scheduling), **MARL** (multi-agent reinforcement learning with a per-building-type policy network), and **MPC** (model-predictive control solving a rolling optimization) head-to-head on identical conditions. |
| **11 Building Types** | Commercial Office, Academic Building, Library, Residential/Hostel, Research Laboratory, Data Center, Gymnasium, Cafeteria, Workshop, Parking Garage, and Mixed Use — each with realistic demand curves. |
| **Per-Building Configuration** | Edit any building's 24-hour demand schedule (weekday and weekend profiles), solar orientation and degradation, and battery charge/discharge limits. |
| **24-Hour Demonstration** | One click runs a full-day, three-policy comparison and routes you to the results. |

### 🧠 Intelligence Layer

| | |
|---|---|
| **Energy Forecasting** | Per-building hourly forecasts of solar generation, demand, and grid price with tier bands. |
| **Weather Impact** | Connect a real-world location and pull live conditions — cloud cover and temperature feed directly into the solar model. |
| **Anomaly Detection** | Streaming detection of demand spikes, solar drops, abnormal battery drain, and grid-overload risk, with severity and expected-vs-actual deltas. |
| **Carbon Intelligence** | Tracks cumulative CO₂ emissions and avoided emissions against a configurable grid emission factor. |
| **What-If Scenario Lab** | Replay the same day under parallel universes — 3× cloud cover, 50% demand surge, doubled tariffs — and compare outcomes side by side. |

### 📊 Insights & Market

| | |
|---|---|
| **Agent Leaderboard** | Ranks every building agent on reward, solar utilization, sharing contribution, and cost. |
| **P2P Energy Marketplace** | Peer-to-peer energy transfers between buildings with a shared-energy limit and transaction log. |
| **Energy Flow Map** | An orbital network visualization of who is sending energy to whom, right now. |
| **Analytics & Export** | Deep-dive charts on every metric, plus one-click export of run data. |
| **Saved Runs & Comparisons** | Persist any run or three-way comparison to the database and reopen it later. |

---

## 🏗 Architecture

```text
┌─────────────────────────────────────────────────────────────────┐
│                        BROWSER (React SPA)                      │
│                                                                 │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌───────────────┐   │
│  │ Dashboard │  │  Live    │  │  Agent   │  │  Scenario &   │   │
│  │ & Analytics│ │ Simulation│  │  Pages   │  │  Market Pages │   │
│  └─────▲────┘  └────▲─────┘  └────▲─────┘  └──────▲────────┘   │
│        │            │             │               │            │
│  ┌─────┴────────────┴─────────────┴───────────────┴────────┐   │
│  │              SIMULATION ENGINE (TypeScript)              │   │
│  │  • 15-min timesteps · physics-informed solar & demand    │   │
│  │  • Baseline rules  • MARL policy nets  • MPC optimizer   │   │
│  │  • Anomaly detection · forecasting · reward engine       │   │
│  └─────────────────────────────▲───────────────────────────┘   │
└────────────────────────────────┼────────────────────────────────┘
                                 │ Supabase JS client (anon key)
┌────────────────────────────────┼────────────────────────────────┐
│                     SUPABASE (Postgres + RLS)                    │
│                                                                 │
│  ┌────────────────┐  ┌────────────────────┐  ┌─────────────┐    │
│  │ simulation_runs │  │ saved_comparisons  │  │ marl_models │    │
│  │ runs + metrics  │  │ baseline/MARL/MPC  │  │ versioned   │    │
│  │ + hourly summary│  │  three-way results │  │ model files │    │
│  └────────────────┘  └────────────────────┘  └─────────────┘    │
└──────────────────────────────────────────────────────────────────┘
```

| Layer | Technology | Responsibility |
|---|---|---|
| UI | React 18 + Tailwind CSS | 15 dashboard pages, dark research-studio aesthetic, animated charts (Recharts) |
| Logic | TypeScript | Deterministic simulation engine, three control policies, forecasting, anomaly detection |
| Optimization | HiGHS (WASM) | Linear programming for the model-predictive control policy, running fully in the browser |
| Persistence | Supabase (Postgres) | Saved runs, saved comparisons, and versioned MARL model registry — with row-level security |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js 18+** — [download the LTS build](https://nodejs.org) (check with `node -v`)
- A free [Supabase](https://supabase.com) account — used for the database

### 1 · Install dependencies

```bash
git clone <your-repo-url>
cd <project-folder>
npm install
```

### 2 · Create your Supabase database

1. Sign in at [supabase.com](https://supabase.com) and click **New project** (the free tier is plenty).
2. When the project is ready, open **Project Settings → API** and copy two values:
   - **Project URL** — looks like `https://abcd1234.supabase.co`
   - **anon public key** — the long key labelled `anon`
3. In the project root, create a file named exactly **`.env`** and paste:

   ```env
   VITE_SUPABASE_URL=https://abcd1234.supabase.co
   VITE_SUPABASE_ANON_KEY=your-long-anon-key-here
   ```

### 3 · Create the tables

The schema lives in five ordered SQL files under [`supabase/migrations`](supabase/migrations).

1. Open your Supabase dashboard → **SQL Editor**.
2. For each file, in filename order (the leading timestamp defines the order):
   copy the full contents → paste into the editor → **Run**.
3. When finished, **Table Editor** should show three tables:
   `simulation_runs`, `saved_comparisons`, `marl_models`.

### 4 · Run the app

```bash
npm run dev
```

Open the printed URL (typically `http://localhost:5173`) and press **Launch Simulation**.
Saved runs, comparisons, and published model versions persist to your Supabase project.

### 5 · Production build (optional)

```bash
npm run build     # outputs an optimized bundle to dist/
npm run preview   # serves the built bundle locally
```

---

## 📸 Screenshots

> Screenshots live in [`docs/screenshots/`](docs/screenshots). Drop your captures there
> using the file names below and they will render automatically.
> Tip: use a wide window (1400px+) and run the simulation first so charts have data.

### Core

| | |
|:---:|:---:|
| **Overview Dashboard** | **Live Energy Simulation** |
| ![Overview Dashboard](docs/screenshots/overview.png) | ![Live Simulation](docs/screenshots/live-simulation.png) |
| **AI Agents** | **Energy Flow Map** |
| ![AI Agents](docs/screenshots/agents.png) | ![Energy Flow Map](docs/screenshots/energy-flow.png) |

### Intelligence

| | |
|:---:|:---:|
| **Energy Forecasting** | **Weather Impact** |
| ![Energy Forecasting](docs/screenshots/forecasting.png) | ![Weather Impact](docs/screenshots/weather.png) |
| **Anomaly Detection** | **Carbon Intelligence** |
| ![Anomaly Detection](docs/screenshots/anomaly.png) | ![Carbon Intelligence](docs/screenshots/carbon.png) |
| **What-If Scenario Lab** | |
| ![What-If Scenario Lab](docs/screenshots/whatif.png) | |

### Insights & Market

| | |
|:---:|:---:|
| **Analytics** | **MPC Optimizer** |
| ![Analytics](docs/screenshots/analytics.png) | ![MPC Optimizer](docs/screenshots/training.png) |
| **Baseline vs MARL vs MPC** | **Energy Marketplace** |
| ![Comparison](docs/screenshots/comparison.png) | ![Energy Marketplace](docs/screenshots/marketplace.png) |
| **Agent Leaderboard** | **Settings** |
| ![Agent Leaderboard](docs/screenshots/leaderboard.png) | ![Settings](docs/screenshots/settings.png) |

---

## 📁 Project Structure

```text
├── src/
│   ├── agents/            # Control policies: MARL model, MPC optimizer, baseline rules
│   ├── components/        # Reusable UI: charts, editors, map, toasts, sliders
│   ├── hooks/             # useSimulation — app-wide simulation state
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

## 💡 Usage Tips

- **First visit:** press *Launch Simulation*, then use **Run 24-Hour Demonstration** on the dashboard — it plays a full day under all three policies and drops you on the comparison page.
- **Change the world:** open **Settings** to edit building count, demand curves, tariffs, battery limits, and the reward weights the agents optimize for.
- **Train and publish models:** the training page accepts model files produced by the notebook in [`notebooks/`](notebooks) and publishes them as new versions in the model registry — you can revert to any previous version at any time.
- **Weather that's real:** on the **Weather Impact** page, pick any city on Earth to pull live conditions into the simulation.

---

## 🛠 Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Blank page after `npm run dev` | Dependencies not installed, or Node below v18 | Re-run `npm install`; verify `node -v` is 18+ |
| "Failed to save run" / data doesn't persist | Missing or wrong `.env` values | Re-check `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then restart the dev server |
| Tables don't exist error | Migration files not yet run | Complete step 3 above, in order |
| `permission denied` in the app | RLS grants missing | Re-run the migration files exactly as provided — each includes its grants |
| Saved run list is empty | Connected to a different Supabase project than before | Data lives per project; verify the URL in `.env` |

---

<div align="center">

**Built for SDG 7 research — affordable and clean energy for all.**

⭐ Star this repo if you find it useful for your research.

</div>
