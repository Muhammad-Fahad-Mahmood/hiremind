# Build progress

Source of truth between build sessions. Each session reads this first and updates it last.

| Phase | Date | Status | Report |
| --- | --- | --- | --- |
| 1 · Foundation and full UI port | Dec 1 (started Nov 30) | ✅ Complete | [PHASE-1](reports/PHASE-1.md) |
| 2 · Auth, roles, profiles, companies, files | Dec 2 | ✅ Complete (PR open) | [PHASE-2](reports/PHASE-2.md) |
| 3 · Jobs, applications, notifications (M1) | Dec 3 | ⏳ Next | |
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

`DEFAULT_LIVE` in `apps/web/src/api/config.js`: **auth, profiles, companies, admin-users, audit**
(`VITE_LIVE_MODULES` overrides; `none` = fully mocked UI).

Live pages: sign-in, register, verify email, forgot/reset password, accept invite (new) · Student profile, Student settings ·
Recruiter company, Recruiter team · Admin users, Admin audit log. Everything else still runs on mock data.

## Current state

- Real accounts: argon2id passwords, 15-minute access JWT + rotating refresh cookie (`hm_rt`, httpOnly, path `/api/auth`)
  with reuse detection that revokes the whole session family; email verification, password reset, team invites
  (one-time hashed tokens); sign out everywhere; suspend/ban/reactivate; admin impersonation (read-only, audited).
- Permission-based RBAC (`apps/api/src/lib/permissions.js`): student, recruiter roles (owner, recruiter, hiring manager,
  interviewer) scoped to their company, admin. Admins can't see company internals.
- Audit log for every sensitive action, searchable in Admin → Audit.
- Files: magic-byte checked uploads (PDF/DOCX/PNG/JPG/WebP), signed time-limited download URLs; local driver tested, S3 driver untested.
- AI service: skill normalization `POST /skills/normalize` — 378-skill taxonomy, exact → alias → fuzzy (≥90, with a
  block-list for look-alikes like Java/JavaScript) → unmapped (stored for admin review).
- Contract: 34 paths in `packages/contracts/openapi.json` (v0.2.0).
- Tests: API 120 (needs `MONGODB_URI_TEST`), web unit 6 (+2 todo), AI 15, Playwright 11 (signed-in crawl of all 48 pages + 7 journeys).
- Demo password for every seeded account: `Demo@12345`.

## Decisions (see docs/adr)

- ADR-0001: monorepo with npm workspaces; Python AI service separate.
- Vitest instead of Jest for the API (native ES modules; same API as Jest).
- Interview scorecard ratings stored as `[{ criterion, score }]` (Mongo map keys can't contain dots, e.g. "Node.js depth").
- Access token in memory only (never localStorage); refresh token only in an httpOnly cookie.
- Live student profile ids reuse the seed key (`cand-001`) so mock applications still link until Phase 3 moves them.
- Claude's sandbox tests against FerretDB (MongoDB-compatible). It lacks `findAndModify` with `select:false`
  projections, so code updates users via `findById` + `save`. CI uses real MongoDB 7.

## Known issues / tech debt (carry forward)

1. Matching formula weaknesses (Phase 5; `it.todo` in `apps/web/src/lib/matching.test.js`).
2. Pages still import lookup helpers from `src/data/*` — replace as each module goes live.
3. ~30 ESLint warnings from the prototype (0 errors).
4. Real LLM providers wired in Phase 4; `LLM_PROVIDER=mock` is the default.
5. Skill taxonomy has 378 skills, not the 1,000 the plan promised. Grow it from the unmapped-skills queue and in Phase 4.
6. S3/MinIO storage driver is written but only the local driver is tested.
7. Recruiter Settings page is still mock (notification preferences move live with notifications in Phase 3).
8. Applications are still mock and per signed-in user, so the old "student applies → recruiter sees it" journey was
   removed from e2e; Phase 3 brings it back against the real API.

## Delivery routine (every phase)

Push branch `phase-<n>` → open PR → CI green → update plan statuses → send the phase report **and a zip backup of the
whole code (`git archive`, named `hiremind-phase-<n>.zip`)** to the PM.

## Next session (Phase 3) starts with

1. Read this file and `docs/reports/PHASE-2.md`; merge PR `phase-2` if not merged.
2. Add `/jobs`, `/applications`, `/notifications` to the contract first, then implement (status machine + history).
3. Switch `jobs`, `applications`, `notifications` to live; restore the cross-panel apply journey in e2e.
