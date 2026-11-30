# Build progress

Source of truth between build sessions. Each session reads this first and updates it last.

| Phase | Date | Status | Report |
| --- | --- | --- | --- |
| 1 · Foundation and full UI port | Dec 1 (started Nov 30) | ✅ Complete | [PHASE-1](reports/PHASE-1.md) |
| 2 · Auth, roles, profiles, companies, files | Dec 2 | ✅ Complete | [PHASE-2](reports/PHASE-2.md) |
| 3 · Jobs, applications, notifications (M1) | Dec 3 | ✅ Complete (PR open) | [PHASE-3](reports/PHASE-3.md) |
| 4 · Resume parsing (C1) + LLM gateway | Dec 4 | ⏳ Next | |
| 5 · JD understanding (C2) + matching (C4) (M2) | Dec 5 | | |
| 6 · Recruiter AI (C5) + pipeline | Dec 6 | | |
| 7 · Student AI (C6, A4, C7) | Dec 7 | | |
| 8 · NL search (C8), interviews (A1), messages (M3) | Dec 8 | | |
| 9 · Trust and safety (A6, A7) | Dec 9 | | |
| 10 · Analytics, fairness, admin ops (M4) | Dec 10 | | |
| 11 · Hardening and AI evaluation | Dec 11 | | |
| 12 · Deployment and delivery (M5) | Dec 12 | | |

## Live modules

`DEFAULT_LIVE` in `apps/web/src/api/config.js`: **auth, profiles, companies, admin-users, audit, jobs, applications, notifications**
(`VITE_LIVE_MODULES` overrides; `none` = fully mocked UI).

Live pages: account pages (sign in, register, verify, forgot/reset, accept invite) · Student: profile, settings, find jobs,
job detail + apply, company profile, saved jobs, applications, notifications · Recruiter: jobs list, job editor (form),
job applicants, candidate stage moves, pipeline moves, company, team, notifications · Admin: users, audit log, notifications.

## Current state

- Phase 2: real accounts, permission-based RBAC, audit log, secure files, skill normalization (see PHASE-2 report).
- Phase 3: jobs (create/edit/publish/pause/close; only verified companies publish; must-have skills required), applications
  (apply with screening answers and knockouts, withdraw, stage rules in `TRANSITIONS`, rejection reason codes, full history),
  saved jobs, notifications (stored, pushed live over Socket.IO at `/api/socket.io`, emailed when the user's preferences allow).
- Admin impersonation is now enforced read-only on the server (any non-GET request is refused).
- The web app uses the real date (the prototype pinned it to 2026-11-30).
- Contract: 50 paths in `packages/contracts/openapi.json` (v0.3.0).
- Tests: API 141 (needs `MONGODB_URI_TEST`), web unit 6 (+2 todo), AI 15, Playwright 14 (signed-in crawl of all pages, 7 Phase 2
  journeys, 3 Milestone 1 journeys across two live browsers).
- Demo password for every seeded account: `Demo@12345`.

## Decisions (see docs/adr)

- ADR-0001: monorepo with npm workspaces; Python AI service separate.
- Vitest instead of Jest for the API (native ES modules; same API as Jest).
- Interview scorecard ratings stored as `[{ criterion, score }]` (Mongo map keys can't contain dots, e.g. "Node.js depth").
- Access token in memory only (never localStorage); refresh token only in an httpOnly cookie.
- Live student profile ids reuse the seed key (`cand-001`) so mock applications still link until Phase 3 moves them.
- Public ids: seeded records keep their prototype id (`job-101`, `app-1004`, `comp-001`) as `id`; records created in the app use
  their ObjectId (`apps/api/src/lib/ids.js`). Routes accept either.
- Find jobs: keyword search runs on the server; match-based sorting and filters stay in the browser until matching moves to
  the AI service (Phase 5).
- Claude's sandbox tests against FerretDB (MongoDB-compatible). It lacks `findAndModify` with `select:false`
  projections, so code updates users via `findById` + `save`. CI uses real MongoDB 7.

## Known issues / tech debt (carry forward)

1. Matching formula weaknesses (Phase 5; `it.todo` in `apps/web/src/lib/matching.test.js`).
2. Some pages still use prototype lookup helpers from `src/data/*` for not-yet-live data; `lib/lookup.js` (`companyOf`) covers jobs.
3. ~30 ESLint warnings from the prototype (0 errors).
4. Real LLM providers wired in Phase 4; `LLM_PROVIDER=mock` is the default.
5. Skill taxonomy has 378 skills, not 1,000. Grow it from the unmapped-skills queue and in Phase 4.
6. S3/MinIO storage driver is written but only the local driver is tested.
7. Recruiter Settings page is still mock.
8. Admin panel jobs/applications counts are still mock data (admin moderation is Phase 9, analytics Phase 10).
9. Seeded job deadlines are real dates (Dec 5–20, 2026); after they pass, those jobs refuse applications. Re-date them in the seed
   before the final demo if needed.
10. Interviews, notes and messages are still mock; mock interviews point at seeded applications, which keep their ids.

## Delivery routine (every phase)

Push branch `phase-<n>` → open PR → CI green → update plan statuses → send the phase report **and a zip backup of the
whole code (`git archive`, named `hiremind-phase-<n>.zip`)** to the PM.

## Next session (Phase 4) starts with

1. Read this file and `docs/reports/PHASE-3.md`; merge PRs `phase-2` and `phase-3` if not merged.
2. Phase 4 needs an LLM API key in `services/ai/.env` (never paste it into chat).
3. Resume upload → parsing (C1) through the LLM gateway; switch `resumes` to live.
