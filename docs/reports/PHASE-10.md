# Phase 10 · Analytics, fairness (A5), admin operations · Milestone M4 · Dec 14, 2026

**Status: Complete** (branch `phase-10`, pull request open; built on Phase 9)

**Milestone M4, feature complete:** every page of the prototype now runs on real data. All rows of the plan's
prototype-to-API map read Live.

**"Done when" from the plan:**
- **The crawl passes with every page on live data, and no mock data is left in the build.**
  - The mock adapter, the live/mock switch (`VITE_LIVE_MODULES`), the demo banner and the prototype data in
    `apps/web/src/data` are gone. The demo data now lives only in the API's seed (`apps/api/src/scripts/seed-data`) and
    reaches the app through the database.
  - A new check, `npm run check:no-mock` (run in CI after the build), fails if any source file imports the seed data, or if
    any of 122 identifying strings from it appears in the built bundle (names, emails, company names, domains, record ids).
  - The crawl test opens every route of all three panels. It fails on demo or prototype wording, an empty page, or any API
    5xx.
- **Analytics totals match direct database counts.**
  - API tests compare the recruiter funnel, weekly series, sources and the funnel CSV with `countDocuments`.
  - They also compare the admin KPIs (students, recruiters, companies, applications this month, MRR by plan) with direct
    counts.

## Delivered

### Recruiter
- **Analytics**, for the last 4/12/26/52 weeks, all jobs or one job:
  - **KPIs against the previous period:** applications, median time to shortlist, shortlist rate, offer acceptance.
  - **Pipeline & trends:** weekly applications, the hiring funnel by the furthest stage reached, sources (AI-found ones
    marked), and time to shortlist by month.
  - **Screening:** how shortlists compare with the AI tier shown at the time, overrides, time to first decision, rejections
    with a reason code, and Weak-tier applicants closed within 3 days.
  - **Candidate quality:** average match of new applicants, score distribution per job, and Strong-tier applicants per week.
  - **AI insights (A8),** such as "Frontend Engineer (React) has a thin pipeline" or "CI/CD is the most common gap for
    Senior DevOps Engineer (3 of 4 applicants)".
- **Fairness report (A5):**
  - **What it shows:** selection rate (shortlisted or further) by self-declared gender, disability or first-generation
    graduate status, with the impact ratio against the best-selected group, the four-fifths rule, and a significance test.
  - **Safeguards:** groups under 5 people aren't reported, and "Not disclosed" is shown but never judged.
  - **Verdict wording:** the summary says whether a gap could be chance at that sample size.
- **Reports:** 7 CSV reports (hiring funnel, time to hire, sources, AI screening, fairness, rejection reasons, interviewer
  activity).
  - **Scheduling:** owners can have them emailed weekly or monthly, with the CSV attached.
  - **Safety:** downloads are audited, and spreadsheet formulas in the data are neutralised.
- **Settings:** the unsaved prototype toggles are gone. The "AI & plan" tab now shows blind review (saved), what the AI
  always does, and the plan's real usage. The Team page shows each role's current permissions.

### Student
- **Optional diversity data:** in Settings → Privacy, once the student turns on consent.
  - **Storage:** kept apart from the profile and never shown to recruiters. It is used only in aggregate fairness reports.
  - **Deletion:** turning consent off, or deleting the account, deletes it at once. It's included in "Export my data".

### Admin
- **Overview:**
  - **KPIs:** students, recruiters, companies, open jobs, applications this month, MRR.
  - **Daily briefing (A8),** written from this week's numbers and the review queues, cached for an hour, with a Refresh
    button.
  - **Also on the page:** queue cards, platform growth, AI service health with LLM spend against budget, and pending
    verifications.
- **Analytics & reports:**
  - **Charts:** growth (new students and recruiters, jobs posted), engagement (applications per job, AI calls per
    application), and revenue (MRR by plan, paying and past-due companies, LLM spend).
  - **CSV exports:** monthly growth, companies with plans and usage, and AI usage and cost.
- **AI operations:**
  - **Health from the API's log of every AI call:** calls, p95 latency and error rate per feature (24 h), daily calls and
    latency (14 days), this month's calls, failures, LLM spend against budget, and the résumé parse failure rate.
  - **Versions and benchmarks:** the version of every AI component, and the fraud model's blind-set precision and recall.
  - **Skill taxonomy review queue:** map to a suggested skill, map to another, accept as new, or dismiss. Decisions apply
    to every later profile and job.
- **Subscriptions & plans:**
  - **Plans:** price and limits (active jobs, seats, AI screenings per month) are editable.
  - **Subscriptions:** each company's plan, status (active, trial, past due, cancelled), renewal date and note are set by
    hand, with usage bars.
  - **Enforcement:** publishing a job over the plan's limit, or inviting a teammate with no free seat, is refused with a
    clear message. A cancelled subscription falls back to Free limits. AI screenings are counted but never block a
    student's application.
- **Configuration:**
  - **Six feature flags that take effect:** recommendations (and the weekly digest), AI talent search, résumé rewriting,
    interview kits, holding risky posts, and blind review by default. A turned-off feature disappears from the UI and its
    endpoints answer "turned off by the administrator".
  - **Also editable:** default matching weights for new jobs, the moderation thresholds (hold at 50 and review at 40 by
    default), and the monthly LLM budget.
  - **Audit:** every change is audited with before and after values.
- **Roles & permissions:**
  - **What you can change:** the permission matrix, which takes effect on the next request.
  - **Guard rails:** a role can only get its own panel's permissions. The admin keeps configuration and user management,
    and a company owner keeps company and team management, so nobody is locked out. A "Reset all" button restores the
    defaults.
- **Notifications & email:**
  - **Announcements:** in-app, email or both, to all users, students, recruiters, company owners or Free-plan companies.
    You confirm the audience size first, can send a test email to yourself, and see the history.
  - **System emails:** each email type with its sent and failed counts for 30 days.
- **System activity:** health of the API, MongoDB, background jobs, the AI service and email, plus an event stream (server
  errors, failed jobs, AI and email failures, sign-in lockouts). It refreshes every 30 seconds.
- **Security:**
  - **Enforced settings:** account lockout after N failed sign-ins (5 by default, for 15 minutes), minimum password length,
    access-token lifetime and API rate limit.
  - **Monitoring and unlock:** sign-in failure statistics; admins can unlock an account from the user list.
  - **Being honest about gaps:** the page says that two-factor authentication isn't available, and the fake "2FA On/Off"
    column was removed.
- **Metrics endpoint:** `GET /api/metrics` in Prometheus format, for admins or a `METRICS_TOKEN`.

### AI service (v0.10.0)
- **Fairness:** `POST /v1/fairness/adverse-impact`.
- **Insights:** `POST /v1/insights/narrate` writes insights only from the numbers it's given. With an LLM, any insight that
  states a number not in the input is dropped and replaced by the template version. Without a key, a template ranks what
  changed most.
- **Metrics and cost:**
  - **`GET /v1/metrics`:** latency per route, LLM calls, tokens and estimated cost, and the version of every component.
  - **Per-request reporting:** each response tells the API its LLM usage (`X-LLM-*` headers), so the API keeps a lasting
    cost record.

### Contract
119 → 145 endpoints (v0.10.0).

## Setting up on a new machine
The new guide, **[docs/SETUP.md](../SETUP.md)**, covers Windows, macOS and Linux:
- prerequisites with versions and install commands
- three database options (Atlas, local MongoDB, Docker)
- the Python environment and the three `.env` files
- seed, run and verify steps, and the tests
- a Docker alternative and a troubleshooting table

I tested it by cloning the repository into an empty folder and following the Linux steps exactly. The steps were
`npm install`, then creating the venv and installing the Python packages, copying the `.env` files, `npm run seed` and
`npm run dev:all`. The AI service, API and web app came up, the database and AI service reported "up", and the admin
could sign in.

## Found and fixed while building
1. **The email-verification banner would have disappeared:** it depended on the removed live/mock switch. The full browser
   suite caught it.
2. **An empty `METRICS_TOKEN=` line in a copied `.env` would have stopped the API from starting.** It now counts as not
   set.
3. **Several pages defaulted to seeded ids (`job-101`, `comp-001`):** Pipeline, Compare, Job Match Lab and the job editor's
   hiring manager. On a fresh database they now pick your first open job or best matches.
4. **FerretDB lacks some MongoDB operators** (used locally and in Claude's sandbox; CI uses MongoDB 7). Those aggregations
   now group in JavaScript, so they work on both.
5. **A single failed AI call marked a service "Degraded"** and put a "9% failure rate" warning in the briefing. It now
   needs at least 3 failures (and 20 calls for the briefing).
6. **Prototype leftovers:** a hard-coded Nexora job description in "Generate with AI" (now AI only), a fake interview-kit
   generator, a "Senior DevOps closes in N days" card, "Applied via HireMind" on one seeded candidate, and greetings fixed
   at "Good evening".

## Demo accounts (password `Demo@12345`)
- Admin: sana.mirza@hiremind.example.com
- Recruiter (Nexora owner): bilal.ahmed@nexora.example.com
- Student: ayesha.khan@mail.example.com

## How to verify (≈ 20 minutes)
1. Merge PRs #4 → #9 → this one (or test on `phase-10`), then run `npm install`, `npm run seed` and `npm run dev:all`. On a
   new computer, follow `docs/SETUP.md`.
2. **Admin:** open Overview and check the KPIs and the briefing. Then Analytics & reports → Export CSV → "Companies, plans
   and usage", which opens in Excel.
3. **Feature flags:** as the admin, open Configuration, turn off "Natural-language talent search" and Save.
   - As the recruiter, Candidates → AI talent search says it's turned off.
   - Turn it back on, then find `config.update` in Audit logs.
4. **Plan limits:** as the admin, open Subscriptions → Nexora → Edit → Cancelled.
   - As the recruiter, publishing a draft job says the Free plan allows 3 active jobs.
   - Set Nexora back to Active.
5. **Recruiter analytics:** open Analytics → Last 52 weeks. Check the funnel and insights, then the Fairness report tab
   (switch the dimension).
6. **Reports:** in Reports, download a CSV and set "Email weekly".
7. **Diversity data:** as the student, Settings → Privacy → turn on diversity data and pick a gender. Turn it off: the
   answer is deleted.
8. **Lockout:** as the admin, open Security. Then sign in 5 times with a wrong password as any student: the account locks.
   Unlock it from Students & recruiters.

## Tests
- **AI service: 216 passed (+15).**
  - Fairness: the 4/5 rule, small-group suppression, "Not disclosed" not judged, the "could be chance" wording, and input
    validation.
  - Insights: template ranking, the faithfulness check that rejects invented numbers, and an LLM insight with a made-up
    number being replaced.
  - Metrics: latency percentiles, token cost, and the per-request usage headers.
- **API: 235 passed (+20).**
  - Analytics totals match database counts (recruiter and admin), and fairness counts only consented data.
  - Reports: CSV that matches the analytics, formula neutralisation, and schedules with the attachment sent once per
    period.
  - The briefing is cached; AI calls are logged with failures; "Degraded" needs 3 failures; taxonomy decisions apply.
  - Settings: feature flags (`FEATURE_OFF`, audited before/after), default weights on new jobs, roles editor scope and
    locked permissions.
  - Plans: cancelled → Free limits, seat limit, plan validation.
  - Security and operations: lockout and unlock, minimum password length, announcements with the email log, system health,
    and Prometheus metrics for admins only.
- **Web unit: 9 passed.** Plus lint (0 errors), build, and the no-mock check.
- **Playwright: 58 passed (+10).**
  - The live-data crawl of every page.
  - Admin overview; recruiter analytics with fairness; report download and schedule.
  - Feature flag off and on; cancelled plan limits; roles edit and reset; announcement to students.
  - Diversity data consent; AI operations, system and security pages; lockout and unlock.

## Known issues / decisions
- **Two-factor authentication isn't implemented,** and the Security page says so.
- **No payment provider:** subscriptions are recorded by hand. A Stripe webhook that updates `Company.subscription` is the
  documented extension.
- **MRR history isn't stored.** The revenue tab shows MRR by plan today, not a trend.
- **The fairness demo groups are small** (7 per gender), so it shows "Review needed" with "could be chance". That's the
  method working honestly; real conclusions need more data.
- **The web bundle is a single 1.2 MB file.** Code-splitting per panel is planned for Phase 11.
- **Recent figures look sparse:** most seeded applications are dated November, so "applications this month" and recent
  weeks are low.
- **PRs #4–#9 are still open.** Merge them in order; this PR then shows only Phase 10.

## Next
Phase 11 · Hardening and AI evaluation (needs about 2 hours from you to check the evaluation labels).
