# Build progress

Source of truth between build sessions. Each session reads this first and updates it last.

| Phase | Date | Status | Report |
| --- | --- | --- | --- |
| 1 · Foundation and full UI port | Dec 1 (started Nov 30) | ✅ Complete | [PHASE-1](reports/PHASE-1.md) |
| 2 · Auth, roles, profiles, companies, files | Dec 2 | ⏳ Next | |
| 3 · Jobs, applications, notifications (M1) | Dec 3 | | |
| 4 · Resume parsing (C1) + LLM gateway | Dec 4 | | |
| 5 · JD understanding (C2) + matching (C4) (M2) | Dec 5 | | |
| 6 · Recruiter AI (C5) + pipeline | Dec 6 | | |
| 7 · Student AI (C6, A4, C7) | Dec 7 | | |
| 8 · NL search (C8), interviews (A1), messages (M3) | Dec 8 | | |
| 9 · Trust and safety (A6, A7) | Dec 9 | | |
| 10 · Analytics, fairness, admin ops (M4) | Dec 10 | | |
| 11 · Hardening and AI evaluation | Dec 11 | | |
| 12 · Deployment and delivery (M5) | Dec 12 | | |

## Live modules

None yet — every page runs on the mock adapter. (`VITE_LIVE_MODULES` is empty.)

## Current state

- Monorepo with `apps/web` (full prototype, 48 pages), `apps/api` (Express skeleton + 6 core models + seed), `services/ai` (FastAPI skeleton + LLM gateway with mock provider).
- `GET /api/health` reports API, database and AI-service status; the web home and login pages show it.
- Tests: API 8 (incl. seed against a real MongoDB-compatible DB), web unit 6 (+2 todo), AI 7, Playwright 52.

## Decisions (see docs/adr)

- ADR-0001: monorepo with npm workspaces; Python AI service separate.
- Vitest instead of Jest for the API (native ES modules; same API as Jest).
- Interview scorecard ratings stored as `[{ criterion, score }]` (Mongo map keys can't contain dots, e.g. "Node.js depth").

## Known issues / tech debt (carry forward)

1. Matching formula weaknesses (fix in Phase 5 when it moves to the AI service; tracked as `it.todo` in `apps/web/src/lib/matching.test.js`):
   a candidate missing 3 of 6 must-haves still reaches "Possible"; an overqualified internship match still scores 85.
2. Pages still import lookup helpers straight from `src/data/*` (`companyById`, `jobById`, `candidateById`). Replace with store/API data as each module goes live.
3. 29 ESLint warnings (unused imports from the prototype) — clean up as pages are touched.
4. `services/ai` real LLM providers raise "not wired" until Phase 4; `LLM_PROVIDER=mock` is the default.

## Next session (Phase 2) starts with

1. `npm install`, start FerretDB (Claude's sandbox) or use Atlas, `npm run seed`.
2. Add `/auth`, `/me`, `/companies`, `/files`, `/admin/users` routes to `packages/contracts/openapi.json` first, then implement.
3. Switch `profiles`, `companies`, `auth`, `admin` modules to live in `apps/web/src/api`.
