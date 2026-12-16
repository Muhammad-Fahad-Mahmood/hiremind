# HireMind AI — Test Report (Phase 11, M5)

**Date:** 17 Dec 2026 · **Build:** branch `phase-11` (PR #11) · **CI:** all four jobs green (web, api, ai, e2e)

## Summary

| Area | Result |
|---|---|
| End-to-end workflows W1–W6 | 6 / 6 pass (Playwright, real API, real MongoDB in CI) |
| Full browser suite | **67 / 67** pass: locally on a fresh seed, and in CI (3.0 min) |
| API tests | **416 / 416**, including the RBAC matrix (252 checks) and the security checklist (12) |
| AI service tests | **271 / 271**, including prompt injection (34) |
| Web unit tests | **14 / 14** |
| RBAC matrix | 36 routes × 7 roles = **252 / 252** as specified |
| Security checklist | All items pass (§3); `npm audit` **0**, `pip-audit` **0** |
| Indexes (`explain()`, MongoDB 7) | **16 / 16** frequent queries use an index; no in-memory sorts |
| Load test (20 connections, CI) | **0 errors** in 10,619 requests; p99 ≤ 481 ms |
| Accessibility (axe-core, WCAG 2.1 AA) | **0** serious or critical violations on 55 pages (was ≈480) |
| Responsive | **0** pages wider than 360 px |
| Open critical bugs | **None.** 14 bugs found and fixed this phase (PHASE-11.md) |

## 1. End-to-end workflows (W1–W6)

Each workflow runs in real browsers against the real API, AI service and database. Several use two or three separate
browser sessions (student, recruiter, admin) to check live updates between them.

| # | Workflow | Test |
|---|---|---|
| W1 | Apply → AI-ranked review → interview → confirm & prep → messages → scorecard → offer → hired → audit trail | `e2e/phase8.spec.js` "W1 (M3)" |
| W2 | New student registers → uploads a resume → reviews and confirms the AI extraction → sees an explained match → applies → recruiter sees them ranked | `e2e/workflows.spec.js` "W2" *(new)* |
| W3 | Recruiter pastes a JD → AI extracts requirements → biased wording blocks publishing → fixed and published → student applies → ranked review with screening summary → rejected with a logged reason → student sees the decision | `e2e/workflows.spec.js` "W3" *(new)* |
| W4 | Talent search in plain language → filters editable as chips → protected-attribute searches blocked → a talent-pool student is invited | `e2e/phase8.spec.js` "W4" |
| W5 | A scam job post is held automatically → admin reviews it → company suspended | `e2e/phase9.spec.js` "W5" |
| W6 | Admin overview, analytics, fairness report, reports, configuration, subscriptions, AI operations | `e2e/phase10.spec.js` "W6" and the other Phase 10 tests |

W3 found a real bug: "Female candidates preferred" didn't block publishing, while "Male candidates only" did. Gender
rules are now the same for every gender, with tests in both directions.

## 2. RBAC matrix

`apps/api/test/rbac.test.js`: every route × every role (anonymous, student, interviewer, hiring manager, recruiter,
company owner, super admin). "Allow" means the permission check passed; "deny" means 401 or 403. Bodies for write routes
are deliberately incomplete, so an allowed role gets a validation error and nothing changes.

- **Phase 2–5 routes:** 12 routes, 84 checks.
- **Phase 6–10 routes (new this phase):** 24 routes, 168 checks. They cover student matches, applications, saved jobs,
  the recruiter dashboard, ranking, applicants, evaluations, notes, stage changes, interviews, scorecards, talent
  search, messages, analytics, plan, verification, report schedules, and the admin moderation, tickets, config,
  subscriptions, roles and briefing routes.
- **Result:** 252 / 252 as specified. No role reached a route it shouldn't, and none was refused one it needs.

Company scoping (a recruiter at another company can't see Nexora's jobs, candidates or applicants) is tested separately
in `journeys.spec.js` and the API tests.

## 3. Security checklist

| Item | How it's enforced | Tested by |
|---|---|---|
| HTTP security headers | Helmet: CSP `default-src 'self'`, HSTS, `nosniff`, `X-Frame-Options`, `Referrer-Policy: no-referrer`; `X-Powered-By` removed | `security.test.js` |
| CORS | Only the configured web origin(s), with credentials; other origins get no CORS headers | `security.test.js` |
| Rate limits | Sign-in/registration/reset: 20 per 15 min per IP. Everything else: 600/min per IP (admin-configurable). Standard `RateLimit-*` headers; account lockout after repeated wrong passwords | `security.test.js`, `phase10.spec.js` (lockout) |
| NoSQL operator injection | `$`-keys and `__proto__`/`constructor` rejected on every request; simple query parser (no objects from query strings); Zod validation on bodies | `security.test.js` (login with `{"$ne": null}`, `?actorRole[$ne]=`, nested `$where`) |
| Request size and format | JSON limit 1 MB → 413; malformed JSON → 400 without parser internals; no stack traces in any response | `security.test.js` |
| Uploads | Type checked by content (magic bytes), not extension; 5 MB limit; storage key is a random UUID, never the file name; downloads by short-lived signed link | `security.test.js`, `files.test.js`, `resumes.test.js` |
| Hidden text and AI instructions in resumes | Hidden (white, tiny, off-page) text removed and reported; instructions flagged, never evidence, never sent to a model | `test_trust.py`, `test_prompt_injection.py` |
| Protected attributes | Search queries about gender, age, religion and similar are blocked before any model sees them; bias check blocks discriminatory JD wording; ranking never uses them | `test_prompt_injection.py`, `journeys.spec.js`, `phase8.spec.js`, `test_jd.py` |
| Passwords and sessions | bcrypt, refresh-token rotation with reuse detection, HTTP-only cookies (Phase 2) | `auth.test.js` |
| Secrets | None in the repository; keys only in `.env` files, which are git-ignored | review + `.gitignore` |
| Dependencies | `npm audit`: 0 vulnerabilities (production and dev). `pip-audit`: 0 | run 17 Dec 2026 |

Dependency upgrades made to reach 0: Mongoose 8 → 9 (MongoDB driver advisories, 2 critical), Zod 3 → 4, React Router
6 → 7 (open redirect), BullMQ 5 → 6, Vite 5 → 8 and Vitest 2 → 5 (dev server). The Zod 4 upgrade changed how
defaults apply to partial updates; that was caught by the API tests and fixed (PHASE-11.md, bug 1).

## 4. Indexes

`apps/api/src/scripts/explain.js` runs on MongoDB 7 in CI (`--check` fails the build if a query scans a collection or
sorts in memory). Result from the CI run of 17 Dec 2026:

| Query | Plan | Index | In-memory sort | Returned / docs examined |
|---|---|---|---|---|
| Job search: open jobs, newest first | LIMIT ← FETCH ← IXSCAN | yes | no | 13 / 13 |
| Applicants of a job by stage | FETCH ← IXSCAN | yes | no | 6 / 6 |
| A student's applications | FETCH ← IXSCAN | yes | no | 2 / 2 |
| Duplicate-application check | LIMIT ← FETCH ← IXSCAN | yes | no | 1 / 1 |
| Ranked candidates for a job | LIMIT ← FETCH ← IXSCAN | yes | no | 0 / 0 |
| Notifications, newest first | LIMIT ← FETCH ← IXSCAN | yes | no | 0 / 0 |
| Unread notification count | FETCH ← IXSCAN | yes | no | 0 / 0 |
| Upcoming interviews of a company | FETCH ← IXSCAN | yes | no | 3 / 3 |
| Messages in a thread | FETCH ← IXSCAN | yes | no | 2 / 2 |
| A student's resume versions | FETCH ← IXSCAN | yes | no | 0 / 0 |
| Sign-in: user by email | LIMIT ← PROJECTION ← FETCH ← IXSCAN | yes | no | 1 / 1 |
| Refresh: session by token hash | LIMIT ← FETCH ← IXSCAN | yes | no | 0 / 0 |
| Admin audit log, newest first | LIMIT ← FETCH ← IXSCAN | yes | no | 10 / 10 |
| Company audit log | LIMIT ← FETCH ← IXSCAN | yes | no | 0 / 0 |
| Open risk flags, newest first | FETCH ← IXSCAN | yes | no | 4 / 4 |
| Moderation queue | FETCH ← IXSCAN | yes | no | 3 / 3 |

Documents examined equal documents returned on every query, so no query reads more than it needs. Four compound
indexes were added this phase: company + start time (interviews), thread + time (messages), company + time (audit
log), and status + detected time (risk flags). The seed data is small, so this proves the plans, not the timings at scale.

## 5. Load test

**Scenario** (`load/k6-smoke.js` for k6; `load/autocannon.mjs` is the same scenario, run in CI):
- 20 concurrent connections, 20 seconds per scenario.
- Signed-in student and recruiter traffic, including the two AI-scored endpoints.
- The run was on a GitHub runner (4 vCPU) against MongoDB 7 and the AI service. The rate limit was raised for the
  test because every connection comes from one IP.

| Scenario | Requests | Req/s | p50 | p90 | p99 | Errors |
|---|---|---|---|---|---|---|
| Student: dashboard, job search, applications, notifications | 2,913 | 146 | 101 ms | 274 ms | 399 ms | 0 |
| Student: AI-scored job matches | 3,986 | 199 | 98 ms | 110 ms | 125 ms | 0 |
| Recruiter: dashboard, jobs, applications | 1,754 | 88 | 155 ms | 437 ms | 481 ms | 0 |
| Recruiter: AI-ranked applicants | 1,966 | 98 | 193 ms | 238 ms | 299 ms | 0 |
| Health check (baseline) | 25,940 | 1,297 | 13 ms | 19 ms | 50 ms | 0 |

**Against the k6 thresholds:**

| Threshold | Result | Status |
|---|---|---|
| Errors < 1% | 0% | met |
| Reads p95 < 500 ms | Worst p97.5 is 462 ms | met |
| AI-scored p95 < 2 s | Worst p99 is 299 ms | met |

**Found by the load test:** concurrent requests for the same student's matches each asked the AI service to re-score the
same pairs. Those requests now share one call (test in `matching.test.js`).

## 6. Accessibility, responsive, keyboard and error states

- **axe-core**, WCAG 2.1 A/AA, on every page of all three panels plus the public pages (55 pages): **0 serious or
  critical violations** (≈480 at the start of the phase).
  - **Contrast:** most of the 480 came from two grey shades and the 600-level status colours, now darkened to 4.5:1.
  - **Missing names:** the rest were icon buttons, selects, sliders and checkboxes without accessible names.
  - **Blind review:** screen-reader labels use the blinded name too.
- **360 px:** no page is wider than the screen. Badges, card headers and log rows wrap; wide tables scroll inside their
  own box.
- **Keyboard Kanban:** cards take focus, Shift+← / Shift+→ moves a card one stage (announced to screen readers), and
  the stage menu works on every screen size. Rejecting still asks for a reason.
- **Error states:**
  - **Error boundary:** a crash shows a recovery message, and a stale page after a deploy offers a reload.
  - **Load-failure banner:** data that fails to load for network or server reasons shows a banner with Retry, instead of
    empty lists. Pages say "couldn't be loaded" rather than "not found" when the server is the problem.
- Gate: `e2e/quality.spec.js` (7 tests), run in CI.

## 7. How to re-run

```bash
npm test -w @hiremind/api                     # API (needs MONGODB_URI_TEST)
cd services/ai && .venv/bin/python -m pytest -q && .venv/bin/python eval/run_eval.py --tag local --check
npm test -w @hiremind/web && npm run test:e2e -w @hiremind/web   # needs the stack running (see SETUP.md)
MONGODB_URI=mongodb://localhost:27017/hiremind_explain node apps/api/src/scripts/explain.js   # real MongoDB, seeds that DB
node load/autocannon.mjs   # or: k6 run load/k6-smoke.js  (API started with API_RATE_LIMIT=100000)
```

## 8. Not covered

- Load at production scale (thousands of users, large collections): the seed is small, so index timings are not
  representative. The plans are.
- Real LLM providers: no key yet. AI features ran in rules/template mode. See AI-EVALUATION.md §5.
- Cross-browser: the suite runs in Chromium only.
- Screen-reader walkthroughs by a person: axe checks the markup, not the experience.
