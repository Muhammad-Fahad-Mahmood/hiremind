# Build progress

Source of truth between build sessions. Each session reads this first and updates it last.

| Phase | Date | Status | Report |
| --- | --- | --- | --- |
| 1 · Foundation and full UI port | Dec 1 (started Nov 30) | ✅ Complete | [PHASE-1](reports/PHASE-1.md) |
| 2 · Auth, roles, profiles, companies, files | Dec 2 | ✅ Complete | [PHASE-2](reports/PHASE-2.md) |
| 3 · Jobs, applications, notifications (M1) | Dec 3 | ✅ Complete | [PHASE-3](reports/PHASE-3.md) |
| 4 · Resume parsing (C1) + LLM gateway | Dec 4 | ✅ Complete (in `main` via PR #4) | [PHASE-4](reports/PHASE-4.md) |
| 5 · JD understanding (C2) + matching (C4) (M2) | Dec 5 | ✅ Complete (PR open) | [PHASE-5](reports/PHASE-5.md) |
| 6 · Recruiter AI (C5) + pipeline | Dec 6 | ⏳ Next | |
| 7 · Student AI (C6, A4, C7) | Dec 7 | | |
| 8 · NL search (C8), interviews (A1), messages (M3) | Dec 8 | | |
| 9 · Trust and safety (A6, A7) | Dec 9 | | |
| 10 · Analytics, fairness, admin ops (M4) | Dec 10 | | |
| 11 · Hardening and AI evaluation | Dec 11 | | |
| 12 · Deployment and delivery (M5) | Dec 12 | | |

## Live modules

`DEFAULT_LIVE` in `apps/web/src/api/config.js`: **auth, profiles, companies, admin-users, audit, jobs, applications, notifications, resumes, matching**
(`VITE_LIVE_MODULES` overrides; `none` = fully mocked UI).

Live pages: account pages (sign in, register, verify, forgot/reset, accept invite) · Student: profile, settings, resumes, find jobs,
job detail + apply, company profile, saved jobs, applications, notifications · Recruiter: jobs list, job editor (form),
job applicants, candidate stage moves, candidate resume tab, pipeline moves, company, team, notifications · Admin: users, audit log, notifications.

## Current state

- Phase 2: real accounts, permission-based RBAC, audit log, secure files, skill normalization (see PHASE-2 report).
- Phase 3: jobs (create/edit/publish/pause/close; only verified companies publish; must-have skills required), applications
  (apply with screening answers and knockouts, withdraw, stage rules in `TRANSITIONS`, rejection reason codes, full history),
  saved jobs, notifications (stored, pushed live over Socket.IO at `/api/socket.io`, emailed when the user's preferences allow).
- Admin impersonation is now enforced read-only on the server (any non-GET request is refused).
- Phase 4: resume parsing (C1). AI service `POST /v1/parse/resume`: pdfplumber (two-column detection) / python-docx (tables) /
  Tesseract OCR → sections → rules → LLM structured output (JSON schema, Pydantic) → grounding check (values must appear in the
  resume) → merge + confidence. Falls back to rules when the LLM is missing or fails. LLM gateway: Anthropic / OpenAI / Gemini /
  mock adapters, retries with backoff, PII redaction (email, phone, links, the candidate's name), versioned prompts, bounded cache.
- API: `resumes` module, `parse-resume` queue (BullMQ with REDIS_URL, else in-process), live progress over Socket.IO (Redis
  pub/sub bridge when a separate worker runs), confirm → profile with stored corrections; applications keep the resume used.
- The web app uses the real date (the prototype pinned it to 2026-11-30).
- Phase 5: matching (C4) runs in the AI service (`/v1/match/batch`, engine 2.0.0 = prototype formula + two caps) and is
  cached in `matchresults` per (profile version, job version); a `rescore` queue recomputes after edits and emits
  `matches.updated`. The browser keeps the identical formula as an offline fallback (`computeMatch`); server scores are
  registered by profile/job version and override it. JD understanding (C2): `/v1/jd/parse`, `/v1/jd/generate`,
  `/v1/jd/check` (bias lexicon; "block" wording can't be published, enforced on the server), talent pool preview over
  students who opted in. Publishing needs confirmed requirements (`requirementsConfirmed`; changing requirements clears it).
- Embeddings: `/v1/embed`, hashing embedder built in, optional fastembed (bge-small) via requirements-embeddings.txt;
  in-memory `VectorIndex`. `SEMANTIC_MODE=focus` (default) keeps the explainable prototype semantic score;
  `embedding` mode exists but its 0–100 mapping is uncalibrated until the Phase 11 evaluation.
- Contract: 62 paths in `packages/contracts/openapi.json` (v0.5.0).
- Tests: API 159 (needs `MONGODB_URI_TEST`), web unit 9, AI 60 (resume fixtures, matching parity on 195 pairs, 16 JDs), Playwright 21.
- Dev: `npm run dev:ai` starts the AI service with the venv Python on 127.0.0.1 (scripts/dev-ai.mjs); AI `/health` reports parsing capabilities (pdf, docx, ocr). Dates shown to users use APP_TIMEZONE (Asia/Karachi).
- Demo password for every seeded account: `Demo@12345`.

## Decisions (see docs/adr)

- ADR-0001: monorepo with npm workspaces; Python AI service separate.
- Vitest instead of Jest for the API (native ES modules; same API as Jest).
- Interview scorecard ratings stored as `[{ criterion, score }]` (Mongo map keys can't contain dots, e.g. "Node.js depth").
- Access token in memory only (never localStorage); refresh token only in an httpOnly cookie.
- Live student profile ids reuse the seed key (`cand-001`) so mock applications still link until Phase 3 moves them.
- Public ids: seeded records keep their prototype id (`job-101`, `app-1004`, `comp-001`) as `id`; records created in the app use
  their ObjectId (`apps/api/src/lib/ids.js`). Routes accept either.
- Find jobs: keyword search runs on the server; scores come from the AI service; sorting and filtering by match happen in
  the browser over those scores (all open jobs are loaded).
- Claude's sandbox tests against FerretDB (MongoDB-compatible). It lacks `findAndModify` with `select:false`
  projections, so code updates users via `findById` + `save`. CI uses real MongoDB 7.

## Known issues / tech debt (carry forward)

1. Semantic fit still uses focus-area overlap by default; embedding-based semantic scoring needs calibration data (Phase 11).
   The fastembed model download is untested here (blocked in Claude's sandbox); the built-in embedder is tested.
2. Some pages still use prototype lookup helpers from `src/data/*` for not-yet-live data; `lib/lookup.js` (`companyOf`) covers jobs.
3. ~30 ESLint warnings from the prototype (0 errors).
4. Real LLM providers are implemented and tested against fake HTTP servers only; no live key has been used in CI or Claude's
   sandbox. First run with a real key is the PM's check (see PHASE-4 report). `LLM_PROVIDER=mock` stays the default.
5. Skill taxonomy has 378 skills, not 1,000. Resume uploads now feed the unmapped-skills queue; grow it from there.
6. S3/MinIO storage driver is written but only the local driver is tested.
7. Recruiter Settings page is still mock.
8. Admin panel jobs/applications counts are still mock data (admin moderation is Phase 9, analytics Phase 10).
9. Seeded job deadlines are real dates (Dec 5–20, 2026); after they pass, those jobs refuse applications. Re-date them in the seed
   before the final demo if needed.
10. Interviews, notes and messages are still mock; mock interviews point at seeded applications, which keep their ids.
11. Resume quality scores (overall/ATS) are empty for uploaded resumes until resume analysis (Phase 7); seeded demo resumes keep
    the prototype's scores and have no original file.
12. Resume Analysis and Improvement pages are still mock (Phase 7).

## Delivery routine (every phase)

Push branch `phase-<n>` → open PR → CI green → update plan statuses → send the phase report **and a zip backup of the
whole code (`git archive`, named `hiremind-phase-<n>.zip`)** to the PM.

## Next session (Phase 6) starts with

1. Read this file and `docs/reports/PHASE-5.md`; merge open PRs (#4 Phase 4 into main, then Phase 5).
2. Recruiter AI (C5): ranked applicants with AI summaries, pipeline board live, compare page live.
3. Applicant ranking now has server scores (`matches` in `/jobs/:id/applicants`); sort and tier filters can move server-side.
