# Project memory

## Product intent & audience

- **EnergyHive Research Studio** (Vite + React + TypeScript): research-grade simulation studio for solar-powered building clusters with multi-agent AI coordination.
- Features span ~15 pages: live 15-minute-step energy simulation with 24-hour demonstration; three control policies (baseline rules, multi-agent RL, model-predictive control); forecasting; weather impact (real-world weather); anomaly detection; carbon intelligence; what-if scenario lab; analytics; agent leaderboard; peer-to-peer energy marketplace.
- 11 building types (office, library, data center, etc.); each building is an autonomous agent deciding when to store, share, or draw energy.
- Audience: researchers, students, and technically savvy users; project framed as SDG 7 (affordable and clean energy) research.

## Brand personality & voice

- Professional, polished, research-oriented; "pro grade" presentation matters to the user (e.g., README quality).
- Voice: precise, feature-confident, plain-language explanations of technical concepts.

## Visual design & UX direction

- Dark aesthetic with violet-and-fuchsia accent palette across the app.
- Visual rhythm: centered headings, dividers, consistent spacing; screenshot-rich, gallery-style presentation preferred (user values strong visual/aesthetic experience).
- Screenshot assets live in `docs/screenshots` (six captures planned: landing, overview dashboard, live simulation, energy flow map, comparison page, agent leaderboard).

## Decisions, constraints & rationale

- Database is presented as **Supabase** in user-facing docs; do **not** mention Bolt.new or Bolt database externally.
- Setup flow uses `.env` for Supabase connection values (authentication credentials stored in env vars, never hardcoded); five SQL setup files run in order in the Supabase SQL editor.
- README uses text-art architecture diagram for portability, badge row, categorized feature tables, and a troubleshooting table.

## Open questions & assumptions

- Awaiting user answer: English-only README or a second language version.
- Screenshots not yet captured; user must add six images per the checklist before image paths render.