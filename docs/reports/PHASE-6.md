# Phase 6 · Recruiter AI (C5) + pipeline · Dec 13, 2026

**Status: Complete** (branch `phase-6`, pull request open; built on Phase 5)

## First: the "changes go back after a refresh" bug
- **Cause found and fixed.** When the browser loads, it combines live records from the server with the prototype's demo
  data. The merge was meant to let live records win, but it kept the demo copy whenever both had the same id. Seeded
  accounts reuse the demo ids (Ayesha is `cand-001` in both). So her saved profile edits *were* saved on the server, but
  after a refresh the page showed the old demo version.
- A new end-to-end test edits Ayesha's profile and reloads. It fails on the Phase 5 code and passes now.
- **Two fields were never saved:** "Target roles" and "Available from" in Job preferences. Both are saved now.
  Consent changes made on the Profile page now also update the rest of the app straight away.
- **Pages that still keep changes only in the browser now say so** with a yellow "Demo page" note at the top: Interviews,
  Messages, Analytics, Reports, admin moderation, verification decisions, risk, support, config and similar.
  On live pages, the few demo-only actions are labelled where they appear (scheduling an interview, Scorecards).
- **Persistence tests:** 5 Playwright tests now change a value, reload and check it's still there. They cover the student
  profile, settings, the recruiter's job fields, company profile and team roles, stage moves, saved jobs, read
  notifications, the default résumé, and now the seeded student.

## Delivered
- **Cited AI evaluations (C5).**
  - For each applicant, the AI service collects the evidence: roles, experience lines, projects, education,
    certifications, skills, plus computed facts like "Covers 5 of 6 must-have skills".
  - Every strength and gap must cite evidence items (E1, E2…). A **checker** removes any point that cites nothing, cites
    an item that doesn't exist, or uses a number that isn't in what it cites. The candidate page shows the evidence list
    and how many points the checker removed.
  - The candidate's name is never sent to the AI and never appears in the text.
  - The recommendation never says "reject". It is "Suggested: move to Shortlist", "Suggested: phone screen first" or
    "Lower fit for this role… Review the profile yourself before deciding".
  - **Nothing in ranking, evaluation or compare changes a stage.** A test checks every application's stage and history
    before and after calling all of them.
  - Evaluations are cached per profile version × job version. Strong and Possible applicants are prepared in the
    background when the ranking loads.
  - Without an AI key, the text comes from the same template as the prototype, now with citations.
- **Ranking and screening summary.**
  - `GET /jobs/:id/ranking` ranks applicants by score and filters by tier, stage and search.
  - Rank is the position among *all* applicants, so filtering doesn't renumber people.
  - The summary covers everyone who applied, e.g. "12 applicants: 11 strong, 1 possible, 0 weaker fits. Most common gap:
    Express.js (5 of 12)."
- **Team notes with @mentions, and an activity timeline.** Notes are saved, visible to the company's team only.
  "@Mehwish" notifies Mehwish. The Activity panel merges stage moves (who moved, to which stage, with the reason) and notes.
- **Company pipelines.**
  - Settings → Pipeline stages lets the owner create pipelines with their own stage names (e.g. Phone screen →
    Technical test → Final interview → Offer) and choose the company default. The job editor can pick a pipeline per job.
  - Each custom stage counts as one of the fixed steps (Screening, Shortlisted, Interview, Offer), which keep the rules:
    allowed moves and what the student sees.
  - Moving between two of your own stages inside the same step (Technical test → Final interview) doesn't notify the
    student again.
  - The pipeline board shows the job's columns.
- **Feedback events.** Every human stage move is stored with the AI score and tier shown at that moment. This is the data
  Phase 10 (fairness report) and Phase 11 (ranking evaluation) need.
- **Blind review, enforced by the server.**
  - Each recruiter turns it on or off for themselves, or follows the company default set by the owner in Settings → AI settings.
  - While it's on, the API strips name, email, phone, links, photo, location and the résumé file name and download from
    every candidate it sends: applicant lists, ranking, candidate page, compare and the résumé tab.
  - Notifications to that recruiter say "New applicant" without the name, and @mentions say "Candidate 001".
  - Ranking and evaluations are computed before redaction, so scores don't change.
  - The blind-review test caught a real leak during this phase: the résumé file name ("Ayesha_Khan_Backend_2026.pdf") still
    showed the name. It's now hidden.
- **Compare** uses the server's cited evaluations for each applicant's top strength, main gap and recommendation.
- **Parsed profile tab** shows the parser's real per-section confidence when the applicant applied with an uploaded
  résumé. When the details were typed in by the candidate, it says so instead of showing made-up percentages.
- **Seed:** job deadlines now move forward when you seed after Dec 3, so demo jobs stay open.
- Contract: 62 → 70 endpoints (v0.6.0).

## How to verify (≈ 15 minutes)
1. Merge PR #4, then PR #5, then this PR (or test on the `phase-6` branch). Run `npm install`, `npm run seed`,
   `npm run dev:all`.
2. **Refresh bug:** sign in as ayesha.khan@mail.example.com → Profile → Edit profile → change the headline → Save → press
   F5. The new headline stays. Do the same with Job preferences → Target roles.
3. **Ranking + evaluation:** sign in as bilal.ahmed@nexora.example.com → Jobs → Software Engineer – Backend. The AI
   screening summary has a sentence from the server. Open a candidate → AI evaluation → expand **Evidence used**.
4. **Notes:** Notes & activity → type "@Mehwish please check" → Enter. Sign in as mehwish.anwar@nexora.example.com: she
   has a notification. Refresh: the note is still there.
5. **Blind review:** as Bilal, click **Blind review** on the applicants page. Names become "Candidate 001"…, and the
   candidate page hides contact details. Refresh: still on. Click again to turn it off.
6. **Pipeline:** Settings → Pipeline stages → New pipeline → rename the third stage to "Technical test" → Save → tick
   "Default for jobs" → Save. Pipeline (job: Backend) now shows a Technical test column; drag a card into it.
7. Pages with a yellow **Demo page** note at the top are not saved yet. That's expected until their phase.

## Tests
- AI service: 80 passed (+20). They cover cited evaluations, the checker (unknown ids, numbers like 40,000 / 40k that
  aren't in the evidence), no candidate name in the AI input or output, no "reject" recommendation, and ranking with the
  screening summary.
- API: 170 passed (+11). They cover:
  - ranking order, rank and filters
  - "advice only: nothing changes a stage"
  - other companies and roles refused
  - evaluation caching, and the AI-down response
  - notes, @mention notifications and the activity timeline
  - pipeline templates and their validation (order, fixed steps), sub-stage moves keeping the stage rules, no student
    notification inside a step
  - feedback events
  - blind review across ranking, application detail, applicants list and résumé, per recruiter and company default, in
    the sign-in response, and in notifications
  - compare
- Web unit: 9 passed.
- Playwright: 32 passed (+10). Phase 6 journeys: summary + cited evaluation, notes surviving a reload, blind review
  surviving a reload and hiding names on three pages, the custom pipeline on the board, demo labels. Persistence: 5 tests.
- Fixed a flaky Phase 5 test that could pick up a background re-score call instead of the talent pool preview.

## Known issues / decisions needed
- **Interviews, scorecards and messages are still demo data** (Phase 7–8), now labelled in the app.
- With no AI key, evaluation text is template-based. It's accurate and cited, but plain. With a key, the AI writes it, and
  the checker still removes anything it can't back up.
- Blind review hides identity in what the API sends. A recruiter who already knows a candidate can still recognise their
  work history; that's normal for blind review.
- Removed a stray Redis dump file (`dump.rdb`) that was committed in Phase 4; it's now ignored.
- PRs #4 and #5 are still open. Merge #4, then #5, then this one; GitHub will then show only the Phase 6 changes here.

## Next
Phase 7 · Student AI (C6, A4, C7): recommendations, résumé analysis and improvement, career assistant.
