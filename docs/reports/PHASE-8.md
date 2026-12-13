# Phase 8 · Natural-language search (C8), talent pool (A9), interviews (A1), messages · Milestone M3 · Dec 14, 2026

**Status: Complete** (branch `phase-8`, pull request open; built on Phase 7)

**"Done when" from the plan:**
- **"young male developers" is blocked.** Tested in the AI service, the API and the browser, plus 17 other protected
  searches and 11 legitimate phrases that must not be blocked.
- **The W1 journey test passes.** It covers all three panels, end to end (see Tests).

**Milestone M3:** every core AI feature (C1–C8) is now live. Interviews and messages, the last big demo-only areas,
now save to the database.

## Delivered
- **AI talent search (C8).**
  - Recruiters describe who they need in plain words, e.g. "Backend developers in Lahore with Node.js and MongoDB,
    2+ years". The search shows how it understood that as chips (skills, role, city, years, relocate, remote,
    education). Removing a chip re-runs the search.
  - Results are ranked by:
    - skill coverage: 55%
    - similarity to the search: 25%
    - role fit: 10%
    - experience fit: 10%
  - Each result shows the matched and missing skills and a line of evidence from the profile.
  - It searches only the company's own applicants and students who opted into the talent pool. Blind review applies.
- **Protected-attribute guard.**
  - **What it blocks:** searches about gender, age, marital or family status, pregnancy, religion, ethnicity or caste,
    disability or health, and appearance.
  - **What's allowed:** job-related phrases such as "single-page app", "legacy/old codebase", "Bachelor's degree",
    "white-box testing", "mentorship" and "agency".
  - **The AI never sees a blocked query.** The guard runs before the AI, and anything the AI returns is checked again.
    Only the allowed filter types exist, so a "gender" filter is refused even if sent directly.
  - **Blocked searches are logged in the admin audit log** (`search.blocked`, with the category but not the words).
- **Talent pool and invitations (A9).**
  - **Inviting:** recruiters invite talent-pool students or past applicants to an open job, once per job.
  - **What the student gets:** a notification and an email, and the job page shows the invitation and the
    recruiter's message.
  - **When they apply:** the invitation is marked "applied".
- **Rediscovery.**
  - When a job is published, HireMind checks the talent pool and tells the team, e.g. "N talent-pool students already
    fit <job>".
  - The notification opens a list of those students with Invite buttons.
  - The Overview's "at risk" card also counts them.
- **Interviews (A1), both panels.**
  - **Scheduling:**
    - Set a date and time in Pakistan time, the type, the length, and where (Meet, Zoom, Teams, on-site with an
      address, or phone).
    - Pick a panel from your team.
    - Scheduling moves the application to Interview and emails the student a calendar invite (.ics) that works in
      Google, Outlook and Apple calendars. The panel gets one too.
  - **Students:** confirm attendance, ask for another time (with a reason), download the calendar file, and get AI prep:
    - likely questions with why they may come up and what a strong answer covers
    - focus areas built from their own résumé
  - **Recruiters:** a real calendar week with previous/next. They can accept a requested new time (an updated invite is
    sent) or cancel (a cancellation invite is sent).
  - **Reminders** go to the student and the panel 24 hours before.
- **Interview kit and scorecards.**
  - **Kit:** questions with why each is asked and a strong/weak rubric. It covers the candidate's must-have gaps, their
    own résumé lines, and a scenario for the role type. There's no name, no AI score, and no protected topics.
  - **Scorecard criteria** come from the job's must-have skills, plus "Problem solving" and "Communication".
  - **Who can submit:** panel members, once the interview has started. Each person can update their own; students
    never see scorecards.
  - **The panel summary is computed from the actual ratings:** who recommends hiring, highly rated areas, and where the
    panel disagrees. The prototype's hard-coded summary text is gone.
- **Messages.**
  - **Recruiters** start a conversation with an applicant, insert company templates (with the candidate's name, job and
    next interview filled in), or ask for an AI draft for the candidate's stage. They edit the draft before sending.
  - **Students** get a new Messages page with an unread badge.
  - **Both sides** are notified; students also get an email. New messages and interview changes show up live, with no
    reload.
- **Email templates** are now real (Settings → Email templates). Each company starts with three defaults and can add,
  edit and delete its own.
- **Recruiter Overview is live.** It shows:
  - open jobs and active candidates
  - new applicants this week compared with last week
  - interviews this week and the next one
  - the median days from applying to shortlist, from real stage history
  - applications per week with the average match
  - **"Today's priorities", computed from the pipeline:** good-fit candidates waiting, a job closing within 7 days with
    fewer than 2 strong applicants (and how many talent-pool fits it has), and the most common missing must-have
    skill.

  The fixed "Docker is the top gap" and "Senior DevOps closes in 2 days" texts are gone.
- **Seed:** the demo interviews (including the completed one with two scorecards) and message threads are now real
  database records. Upcoming interviews are moved so they're always in the future.
- Contract: 80 → 100 endpoints (v0.8.0).

## Bugs found and fixed along the way
1. **Interviewers lost access to their company page.** The new email-templates routes applied a permission check to
   every company route. The existing permissions test caught it; the check now applies only to those routes.
2. **Recruiters listing interviews would have crashed.** A permission lookup used a field that doesn't exist. Found by a
   new test, fixed for all four checks.
3. **Scorecard ratings were lost.** The form briefly showed two placeholder criteria while the job's real criteria
   loaded, so ratings entered in that moment disappeared and Submit stayed disabled. The form now waits for the real
   criteria.
4. **The recruiter didn't see a student's confirmation until a refresh.** Interview and message notifications now
   refresh those lists live.
5. **Criteria like "Node.js depth" couldn't be stored** (the database doesn't allow dots in keys). Ratings are stored
   as a list.
6. **A placeholder Interview model from Phase 1** was replaced by the real one.

## How to verify (≈ 20 minutes)
1. Merge PRs #4 → #5 → #6 → #7 → this one (or test on `phase-8`), then run `npm install`, `npm run seed` and
   `npm run dev:all`.
2. **Search:**
   1. As bilal.ahmed@nexora.example.com, open Candidates and search "young male developers". The search is blocked
      with an explanation.
   2. Search "Node.js developers in Lahore". Chips appear; remove "City: Lahore".
   3. Click "Invite to apply" on a talent-pool result.
3. **Interview:**
   1. Open an applicant → Schedule interview. Pick a time, a panel member and Meet, then confirm.
   2. Sign in as ayesha.khan@mail.example.com (if you scheduled for her). Interviews shows it: confirm, look at AI prep,
      and download the .ics file.
   3. Back as Bilal, the interview shows "Confirmed". Once the start time is within 15 minutes, use Submit feedback;
      the criteria come from the job's must-haves.
4. **Messages:**
   1. As Bilal, open Messages → New message → pick an applicant → AI draft → edit → Send.
   2. As the student, open Messages and reply.
   3. Bilal sees it without a reload.
5. **Rediscovery:** open Candidates with `?job=job-101` in the address (or click an "already fit" notification after
   publishing a job).
6. **Overview:** priorities and numbers match your pipeline.
7. **Admin:** Audit logs → search "interview.schedule" and "scorecard.submit".

## Tests
- **AI service: 175 passed (+44).**
  - The protected-attribute guard: "young male developers", 17 blocked and 11 allowed phrases; a blocked query never
    reaches the model; model output is checked and limited to the allowed filters.
  - Search ranking with filters and evidence; rediscovery equals the matching engine.
  - Interview kit: grounded, no name or score, deterministic.
  - Message drafts for six kinds, and the AI's numbers are guarded.
- **API: 197 passed (+18).** They cover:
  - blocked search, audited and never ranked
  - only allowed filters
  - pool limited to applicants and opted-in students
  - roles without search refused; blind review in results
  - invitations: once only, then "applied"
  - rediscovery notification
  - scheduling: moves the stage, sends an .ics at 06:00 UTC for 11:00 PKT
  - past times, outsiders and other companies refused
  - confirm, reschedule request, then the recruiter reschedules (updated invite)
  - scorecard rules (only after the start, only the panel, dots in criteria, hidden from students)
  - kit and prep; reminders once, 24 hours ahead
  - messages both ways with unread flags; only the two sides can read; students can't start conversations
  - drafts and templates; the overview
- **Web unit: 9 passed.**
- **Playwright: 43 passed (+5).**
  - **W1 (M3):** a new student applies → the recruiter sees the AI-ranked list and cited evaluation → schedules an
    interview → the student confirms and sees AI prep → the recruiter sends an edited AI draft and the student
    replies → the recruiter submits a scorecard → Offer → Hired → the student sees Hired after a reload → the admin
    finds `interview.schedule` and `scorecard.submit` in the audit log.
  - Also: talent search with a blocked query, chip editing and an invite; rediscovery; the live overview; email
    templates surviving a reload.

## Known issues / decisions needed
- **Calendar sync** is by .ics invite; there's no direct Google or Outlook calendar API, which would need OAuth apps.
  Video links are pasted in; HireMind doesn't create meetings.
- **Reminders** run every 15 minutes inside the API or worker process, which is fine for the demo. On a free host that
  sleeps, reminders are sent when it wakes up.
- **Students can reply but can't start conversations** with companies, which avoids spam. Tell me if you want that
  changed.
- **No AI key:** message drafts and interview kits use templates. They're grounded and safe, but plain.
- **Still demo pages:** recruiter Analytics and Reports (Phase 10), and admin trust & safety pages (Phase 9). They're
  labelled in the app.
- **PRs #4–#7 are still open.** Merge them in order; this PR then shows only Phase 8.

## Next
Phase 9 · Trust and safety: verification, moderation (A6), risk, tickets (A7).
