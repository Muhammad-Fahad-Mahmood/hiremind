# Phase 3 · Jobs, applications, notifications (Milestone 1) · Dec 3, 2026

**Status: Complete** (branch `phase-3`, pull request open for review, built on top of `phase-2`)

## Delivered
- **Jobs.** Recruiters create jobs as drafts, edit them, publish, pause and close them. Only **verified companies** can
  publish, and a job needs at least one must-have skill first. Closed jobs can't be edited or reopened; duplicate them instead.
  Every publish/pause/close is audited.
- **Find jobs (students).** Keyword search runs on the server (title, skills, department and company name). Filters, AI match
  sorting and pagination work on top. Job detail and company profile pages load from the API.
- **Applications.** Students apply with their resume and answers to the job's screening questions. A "No" to a knockout
  question is refused, and so are duplicates, drafts, closed jobs and past deadlines. Students can withdraw.
- **Stage moves.** Recruiters move applications through the pipeline from the applicants list, the candidate page or the
  pipeline board. The server enforces which moves are allowed (e.g. Hired only after Offer). Rejection needs a reason code,
  and the student only sees a neutral "not selected" message. Every move is kept in the application's history.
- **Notifications.** Stored in the database and pushed **live** (Socket.IO): the bell updates without a reload. Status changes
  are also emailed when the student's notification settings allow it. Recruiters get "new applicant" notifications.
- **Saved jobs** are stored on the account and survive sign-out.
- **Security fix from Phase 2:** admin impersonation was described as read-only but the server didn't enforce it. Now any
  change made while impersonating is refused (tested).
- **Contract:** 34 → 50 endpoints.

## Milestone 1 demo (live)
A student applies → the recruiter sees the applicant appear and moves them to Shortlisted → the student's bell lights up,
the Applications page shows "Shortlisted" and an email arrives → the recruiter rejects with a reason → the student sees
"Not selected" (no reason shown). All without reloading either browser.

## Pages now live
Phase 2's 6 pages plus: Student find jobs, job detail + apply, company profile, saved jobs, applications, notifications;
Recruiter jobs list, job editor (form), job applicants, pipeline moves, notifications; Admin notifications.

## How to verify (≈ 20 minutes)
1. Merge PR #1 (Phase 2) first, then check out `phase-3`, run `npm install` (adds Socket.IO), `npm run seed`, `npm run dev:all`.
2. Browser 1: sign in as **bilal.ahmed@nexora.example.com** (password `Demo@12345`), open Jobs → *Frontend Engineer (React)*.
3. Browser 2 (private window): register a new student, open Find jobs → *Frontend Engineer (React)* → Apply now → Submit.
4. Browser 1: the new applicant appears in the list and the bell shows a new notification, without reloading.
5. Browser 1: change the applicant's stage to *Shortlisted*. Browser 2: the bell shows "Application moved to Shortlisted";
   the API console prints the email.
6. Browser 1: set the stage to *Rejected*, pick a reason, Reject. Browser 2: Applications → Closed shows "Not selected".
7. Browser 1: Jobs → ⋯ on a job → Duplicate → ⋯ on the copy → Publish. Browser 2: search for it and save it; reload → still saved.
8. Sign in as **faisal.rehman@nexora.example.com** (hiring manager) and try to publish the *Data Analyst* draft → refused.

## Tests
- API: 141 passed (+21): jobs (search, filters, pagination, visibility, lifecycle, verified-company rule, validation),
  applications (apply rules, knockouts, stage rules, reason codes, history, withdraw, cross-company isolation),
  notifications (read/unread, ownership, email preferences), saved jobs, impersonation read-only, Socket.IO push
- AI service: 15 passed · Web unit: 6 passed, 2 todo
- Playwright: 14 passed, including the Milestone 1 journey across two live browsers

## Known issues / decisions needed
- **Match ranking still runs in the browser** (as in the prototype) until Phase 5 moves matching to the AI service. Server-side
  sorting by match comes then.
- **Seeded deadlines are real dates** (Dec 5–20). After they pass, those demo jobs stop taking applications; I can re-date the
  seed before the final demo.
- **Admin counts** of jobs and applications are still demo data until Phases 9–10.
- Interviews, notes and messages are still mock (Phase 8).

## Next
Phase 4 · Resume parsing (C1) + LLM gateway · Dec 4 — needs an LLM API key in `services/ai/.env` (don't paste it in chat).
