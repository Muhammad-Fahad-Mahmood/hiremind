# Build progress

Source of truth between build sessions. Each session reads this first and updates it last.

| Phase | Date | Status | Report |
| --- | --- | --- | --- |
| 1 · Foundation and full UI port | Dec 1 (started Nov 30) | ✅ Complete | [PHASE-1](reports/PHASE-1.md) |
| 2 · Auth, roles, profiles, companies, files | Dec 2 | ✅ Complete | [PHASE-2](reports/PHASE-2.md) |
| 3 · Jobs, applications, notifications (M1) | Dec 3 | ✅ Complete | [PHASE-3](reports/PHASE-3.md) |
| 4 · Resume parsing (C1) + LLM gateway | Dec 4 | ✅ Complete (in `main` via PR #4) | [PHASE-4](reports/PHASE-4.md) |
| 5 · JD understanding (C2) + matching (C4) (M2) | Dec 5 | ✅ Complete (PR #5 open) | [PHASE-5](reports/PHASE-5.md) |
| 6 · Recruiter AI (C5) + pipeline | Dec 13 | ✅ Complete (PR #6 open) | [PHASE-6](reports/PHASE-6.md) |
| 7 · Student AI (C6, A4, C7) | Dec 13 | ✅ Complete (PR #7 open) | [PHASE-7](reports/PHASE-7.md) |
| 8 · NL search (C8), interviews (A1), messages (M3) | Dec 14 | ✅ Complete (PR #8 open) | [PHASE-8](reports/PHASE-8.md) |
| 9 · Trust & safety: verification, moderation (A6), risk, tickets (A7) | Dec 14 | ✅ Complete (PR #9 open) | [PHASE-9](reports/PHASE-9.md) |
| 10 · Analytics, fairness, admin ops (M4) | Dec 14 | ✅ Complete (in `main` via PR #10) | [PHASE-10](reports/PHASE-10.md) |
| 11 · Testing, hardening and AI evaluation | Dec 17 | ✅ Complete (PR #11 open; label review by the PM pending) | [PHASE-11](reports/PHASE-11.md) · [AI-EVALUATION](reports/AI-EVALUATION.md) · [TEST-REPORT](reports/TEST-REPORT.md) |
| Deployment kit (before Phase 12) | Dec 17 | ✅ Ready (branch `deploy`) | [Render](DEPLOY-RENDER.md) · [Oracle](DEPLOY.md) |
| 12 · Deployment and delivery (M5) | | ⏳ Next | |

## Live modules

Every page runs on the live API (Milestone M4, Phase 10). The prototype's mock adapter, `VITE_LIVE_MODULES`, the demo
banner and `apps/web/src/data` are gone; the demo data set now lives only in `apps/api/src/scripts/seed-data` and reaches
the app through the database (`npm run seed`). `npm run check:no-mock -w @hiremind/web` (in CI after the build) fails if a
seed record's identifying strings appear in the built bundle or any source file imports the seed data. The crawl test
fails on demo/prototype wording, an empty page or any API 5xx on every route.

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
- Phase 6: cited evaluations (AI `/v1/evaluate`: evidence E1…, checker drops uncited claims and unsupported numbers, no name,
  never "reject"), cached in `evaluations` per (profile version, job version, eval version) with an `evaluate` queue that
  pre-warms Strong/Possible. API `recruiting` module: `/jobs/:id/ranking` (+ screening summary), `/jobs/:id/compare`,
  `/applications/:id/{evaluation,notes,activity}`, `/companies/me/pipeline` (templates; custom stage → fixed base stage via
  `lib/pipeline.js`; `subStage` on applications), `/me/recruiter-prefs` (blind). Blind review is server-side (`lib/blind.js`,
  `forViewer`); the effective setting is `user.blind` in sign-in and `/auth/me`. `feedbackevents` records every human move
  with the score shown. The store's `reload()` re-runs bootstrap (used when blind review changes).
- Phase 7: AI `/v1/analyze/resume` (`app/analysis/rubric.py`, 30 checks, deterministic; ATS checks need the parse's new
  `layout` facts), `/v1/generate/rewrite` + `/generate/tailor` (`rewrite.py`; `guard()` replaces numbers not in the resume
  with [number]; LLM variants naming skills the student lacks are dropped), `/v1/recommend`, `/v1/career`, `/v1/match/external`
  (`career.py`). API `student-ai` module under `/api/me/…`: resume-analysis (+history; `resumereports` keyed by resume ×
  parsedAt × profileVersion × rubric version; scores copied to `Resume.scores`), rewrites (+apply: refuses [placeholders],
  records `rewritedecisions`), tailor, recommendations (+feedback in `recofeedbacks`), career, match-lab/external, dashboard;
  weekly digest scheduler (Mondays 09:00 APP_TIMEZONE, `User.lastDigestAt`; `POST /api/dev/digest`).
- Phase 8: AI `app/recruit/search.py` (`guard()` protected-attribute check runs before any model and on model output;
  `Filters` schema is the only filter set; `rank`, `rediscover`), `app/recruit/kit.py` (interview kit + message drafts).
  API `modules/hiring`: `/api/talent/{candidates,invitations,rediscovery/:jobId}`, `/api/me/invitations`,
  `/api/interviews` (+ `/:id`, `/ics`, `/confirm`, `/reschedule-request`, `/scorecards`, `/prep`),
  `/api/applications/:id/interview-kit`, `/api/messages/{threads,threads/:id,threads/:id/messages,unread,draft}`,
  `/api/companies/me/email-templates`, `/api/recruiter/dashboard`. Models in `models/Hiring.js` (Invitation, Interview —
  ratings stored as [{criterion, score}] —, Thread, Message, EmailTemplate). `lib/time.js` (PKT ↔ UTC), `lib/ics.js`.
  Rediscovery queue on publish; reminder scheduler every 15 min (`POST /api/dev/reminders`). Web: `lib/hiring.js`
  (`useInterviews`, unread, .ics download), `components/Conversations.jsx` (both panels), socket notifications of type
  interview/message/invitation invalidate the matching react-query caches.
- Phase 9: AI `app/trust/` (`fraud.py` rules + `textmodel.py` logistic regression trained by
  `scripts/train_fraud_model.py` on `data/jobs_labelled.jsonl`, metrics in `data/fraud_model.json` incl. the blind set;
  `risk.py` company risk + Isolation Forest + ticket triage/replies), `routes_trust.py` (`/v1/risk/{job,model,company,anomaly}`,
  `/v1/tickets/{classify,reply}`). Hidden-text detection in `parsing/extract.py`. API `modules/trust`: `/api/admin/{moderation,
  companies,risk,tickets,complaints}` and `/api/support/{tickets,reports}`; models in `models/Trust.js` (RiskFlag, Ticket,
  Complaint, Counter); `Job.moderation` statuses approved/review/pending/hidden/removed + `companyHold`; `publicJobFilter()`
  is the one definition of a public job; `Company.status` suspended blocks sign-in. Nightly anomaly scan 02:00 PKT.
  `MODERATION_HOLD_THRESHOLD` (50) / `MODERATION_REVIEW_THRESHOLD` (40). Seed: `scripts/seed-trust.js` (Brightpath scam company).
  JD paste keeps non-skill prose under requirement headings in the summary (so it is shown and risk-scored).
- Phase 10: platform settings in one `settings` document (`lib/settings.js`, read synchronously via `settings()`, refreshed
  every 15 s, on every request in tests): feature flags (`requireFeature()` → 403 `FEATURE_OFF`; `/api/config/public` for the
  UI's `useFeatures()`), default matching weights, moderation thresholds (env vars still win), AI budget, security (lockout
  attempts/minutes on `User.failedLogins`/`lockedUntil`, min password length in `passwordSchema`, access-token minutes, API rate
  limit), role overrides (`permissionsFor` merges them; `ROLE_SCOPE` and `LOCKED` guard the editor), plans. Billing:
  `lib/billing.js` (`effectivePlan`, `assertCanPublish` → 402 `PLAN_LIMIT`, `assertSeatAvailable`, `usageFor`);
  `Company.subscription` set by admins. Analytics: `modules/analytics` (`/api/analytics/recruiter`, `/recruiter/fairness`,
  `/api/reports` CSV + weekly/monthly email schedules on `Company.reportSchedules`), admin `modules/admin/ops.routes.js`
  (`/api/admin/{metrics,briefing,reports/:type,ai/services,taxonomy/queue,plans,subscriptions,config,roles,broadcasts,emails,
  system,security}`), `/api/metrics` (Prometheus; admin token or `METRICS_TOKEN`). New collections in `models/Ops.js`:
  `aicalls` (every AI call with service, ms, outcome and LLM tokens/cost from the AI service's `X-LLM-*` headers; TTL 120 d),
  `emaillogs` (kind per `EMAIL_KINDS`), `broadcasts`, `demographics` (consented diversity data, never read outside the
  fairness report; withdrawing consent or deleting the account deletes it), `skillaliases` (taxonomy queue decisions,
  applied in `lib/skillsClient.js`). `lib/ops.js`: request timing and an event ring buffer for System activity.
  Aggregations that FerretDB lacks (`$dateToString`, `$ifNull`, `$cond`) are grouped in JavaScript instead.
  AI service 0.10.0: `app/insights/fairness.py` (4/5 rule, groups < 5 suppressed, "Not disclosed" never the reference,
  two-proportion z-test), `app/insights/narrate.py` (A8: insights only from the numbers given; an LLM insight with a number not
  in the input is dropped and replaced by the template), `app/ops/metrics.py` (per-route latency, LLM tokens and estimated cost,
  `GET /v1/metrics` with component versions).
- Parser: "(cid:N)" glyphs are cleaned and counted (`layout.unreadableGlyphs`); `numbers()` understands unit suffixes;
  JD rules read inline headings and "is a plus" sentences.
- Seed shifts job deadlines forward by the days since 2026-12-03 so open demo jobs stay open.
- Contract: 145 paths in `packages/contracts/openapi.json` (v0.10.0).
- Tests: API 235 (needs `MONGODB_URI_TEST`), web unit 9, AI 216, Playwright 58 (incl. W1, Phase 9 and 10 demos, reload-persistence, live-data crawl).
- Setup on a new machine: `docs/SETUP.md` (Windows, macOS, Linux; verified on a fresh clone).
- Dev: `npm run dev:ai` starts the AI service with the venv Python on 127.0.0.1 (scripts/dev-ai.mjs); AI `/health` reports parsing capabilities (pdf, docx, ocr). Dates shown to users use APP_TIMEZONE (Asia/Karachi).
- Demo password for every seeded account: `Demo@12345`.

## Decisions (see docs/adr)

- ADR-0001: monorepo with npm workspaces; Python AI service separate.
- Vitest instead of Jest for the API (native ES modules; same API as Jest).
- Interview scorecard ratings stored as `[{ criterion, score }]` (Mongo map keys can't contain dots, e.g. "Node.js depth").
- Access token in memory only (never localStorage); refresh token only in an httpOnly cookie.
- Public ids: seeded records keep their prototype id (`job-101`, `app-1004`, `comp-001`) as `id`; records created in the app use
  their ObjectId (`apps/api/src/lib/ids.js`). Routes accept either.
- Find jobs: keyword search runs on the server; scores come from the AI service; sorting and filtering by match happen in
  the browser over those scores (all open jobs are loaded).
- Claude's sandbox tests against FerretDB (MongoDB-compatible). It lacks `findAndModify` with `select:false`
  projections, so code updates users via `findById` + `save`. CI uses real MongoDB 7.

## Known issues / tech debt (carry forward)

1. Semantic fit still uses focus-area overlap by default. The Phase 11 evaluation measured it (removing it costs the most
   precision) but didn't calibrate the optional embedding mode; that needs real data.
   The fastembed model download is untested here (blocked in Claude's sandbox); the built-in embedder is tested.
2. (Fixed in Phase 10) no page uses prototype data any more.
3. (Fixed in Phase 11) 0 ESLint warnings.
4. Real LLM providers are implemented and tested against fake HTTP servers only; no live key has been used in CI or Claude's
   sandbox. First run with a real key is the PM's check (see PHASE-4 report). `LLM_PROVIDER=mock` stays the default.
5. Skill taxonomy has 378 skills, not 1,000. Resume uploads now feed the unmapped-skills queue; grow it from there.
6. S3/MinIO storage driver is written but only the local driver is tested.
7. (Fixed in Phase 10) recruiter Settings shows only saved settings (pipelines, blind review, templates) and the plan's usage.
8. (Fixed in Phase 10) admin figures come from the database.
9. (Fixed in Phase 6) seeded deadlines now shift forward at seed time.
10. Interviews, scorecards, messages and notes are live (Phase 6/8). Calendar sync is by .ics; meeting links are pasted.
11. Seeded demo resumes have no original file, so their analysis has no ATS score (by design; upload a file to get one).
12. Learning plans: hand-written steps for 15 skills, generic plan for others.
13. Two-factor authentication isn't implemented (the Security page says so). Stripe isn't connected: subscriptions are recorded
    by hand; a webhook updating `Company.subscription` is the documented extension.
14. (Fixed in Phase 11) panels are code-split; first load 310 KB.
15. The fairness report has small seeded groups (7 per gender), so it shows "Review needed" with "could be chance": an honest
    demo of the method, not a finding.

## Delivery routine (every phase)

Push branch `phase-<n>` → open PR → CI green → update plan statuses → send the phase report **and a zip backup of the
whole code (`git archive`, named `hiremind-phase-<n>.zip`)** to the PM.

16. Phase 11 evaluation labels are drafted by Claude; human review pending (services/ai/eval/REVIEW.md). Until then the
    AI-EVALUATION numbers are provisional.
17. FerretDB (Claude's sandbox) locks up under concurrent writes and has no `explain`; load and index results come from CI's
    MongoDB. CI pulls `mongo:7` via `mirror.gcr.io` (Docker Hub rate limit).
18. Node 20.19+ / 22.12+ required since Phase 11 (Vite 8, Mongoose 9).

## Next session (Phase 12) starts with

1. Read this file and `docs/reports/PHASE-11.md`; check PR #11 is merged.
2. If the PM has returned the review sheets: `eval/review.py score --apply`, `run_eval.py --tag human`, update
   AI-EVALUATION.md §1–2 with the human-checked numbers and the agreement figures.
3. Deployment (M5): production Docker images, environment and secrets, hosted MongoDB, HTTPS, backups, monitoring, the
   demo script and final documentation.
