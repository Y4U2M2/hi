# Project memory

## Product intent & audience

- Vite + React app simulating an energy microgrid with multiple building types (office, hostel, data center) and MARL (multi-agent reinforcement learning) agents controlling battery/solar/grid decisions.
- Audience appears research/demo-oriented; user cares about accuracy of claims (e.g., not overstating dataset usage publicly in README).

## Brand personality & voice

- User values honesty and verifiability in documentation; assistant should avoid unsupported claims about data provenance.

## Visual design & UX direction

- (Not yet established this turn.)

## Decisions, constraints & rationale

- **No external datasets are used.** Earlier versions claimed UCI ElectricityLoadDiagrams20112014, UCI Tamil Nadu Electricity Board, and NREL solar data as sources; current code has zero references to them. All energy data is simulation-generated:
  - Demand: hand-written 24-hour curve shapes per building type (office, hostel morning/evening peaks, flat data center).
  - Solar: bell curve peaking ~12:30pm, with a simulated cloud-cover model.
  - Grid prices: configurable off-peak/normal/peak tiers.
- **Only live real-world input:** weather — app fetches live weather for a user-selected city from an online API at runtime. No energy-load data from external sources.
- **MARL trains without a dataset** (correct RL intuition): agents learn via episodes inside the simulation; training notebook lives in `notebooks/`, and trained policies are uploaded to the database as model versions.
- Avoid reusing the old "Data Sources" claim in public docs (README doesn't make it); it doesn't match the code.
- Known limitation: learned policies reflect idealized demand curves, not real measured loads.

## Open questions & assumptions

- User may want to integrate real datasets later (UCI household load profiles for demand; NREL irradiance for solar) to make the simulation research-defensible — offered as a future step, not yet requested to implement.
- Assumption: simulation parameters were merely *inspired* by those public datasets; no historical artifact of actual dataset loading was found in the codebase.