# Phase 9 · Trust and safety: verification, moderation (A6), risk, tickets (A7) · Dec 14, 2026

**Status: Complete** (branch `phase-9`, pull request open; built on Phase 8)

**"Done when" from the plan:**
- **Nothing is suspended without an admin action.** An API test covers the whole trust suite:
  - Scam posts are held, scans run, alerts are raised and reports are filed, yet the number of suspended accounts only
    changes through admin actions.
  - Every suspension in the audit log is by an admin and carries a reason.
  - A separate test confirms the nightly anomaly scan never suspends anyone.
- **Fraud model precision and recall are reported on held-out data** (in the table below, on the admin moderation page
  and at `GET /v1/risk/model`).

## A note on how this phase was built
- **What happened:** when this phase started, the workspace already held an almost-complete, uncommitted Phase 9. It came
  from an earlier run of this same session that was cut off when the workspace restarted (01:53).
- **What I did with it, as you chose:** I backed it up to a local branch (`phase-9-found`, not pushed), audited every
  change, re-ran every test, wrote the missing browser tests, and fixed what testing the demo uncovered (see below).

## Fraud model: precision and recall
Logistic regression on hashed words and word pairs (plain Python, deterministic), combined with explicit fraud rules.
Dataset: 740 labelled posts (30% scams); the train/test split is fixed by a hash of each post.

| Evaluated on | Posts | Precision | Recall | F1 |
|---|---|---|---|---|
| Model only, held-out 25% of the dataset | 196 | 1.00 | 1.00 | 1.00 |
| Model only, 40 hand-written posts | 40 | 1.00 | 0.60 | 0.75 |
| **Model + rules (what runs), held-out 25%** | 196 | 1.00 | 1.00 | 1.00 |
| Model + rules, hand-written development set | 40 | 0.95 | 1.00 | 0.98 |
| **Model + rules, blind set (written afterwards, never tuned on)** | 30 | **0.92** | **0.80** | **0.86** |

**How to read this:**
- **Use the blind-set row as the real estimate.** The held-out 25% comes from the same templated dataset, so its perfect
  score is easy to get and shouldn't be quoted alone. The blind set is the honest figure for your report: about 1 in 13
  flagged posts is a false alarm, and 1 in 5 scams slips past the hold. The rules carry most of the recall on new
  wording.
- **Why the trade-off is acceptable:** a false alarm only holds a post for an admin's review; it doesn't reject it.
- **To reproduce:** `services/ai/scripts/train_fraud_model.py` rebuilds the model and prints these numbers in about
  2 seconds.

## Delivered
- **Job moderation (A6).**
  - **Scoring:** every published job is scored (rules, the text model, salary far above similar roles, duplicate text,
    unverified or brand-new company).
    - Risk **50+** is held: hidden from students until an admin decides.
    - Risk **40–49** stays public but is listed for review.
    - Three or more user reports also put a job in the queue.
  - **What the recruiter sees:** "Under review", never the risk details.
  - **Admin actions:** approve, hide and ask for an edit (an edited job is re-checked), or remove (each with a note), or
    suspend the company straight from the card. The page shows the model's blind-set precision and recall.
  - **If the AI service is down,** publishing still works and the check is queued.
- **Companies and verification.** The verification queue is risk-scored and every reason is shown (documents, account
  age, a burst of posts, shared IPs with suspended accounts, risky jobs). Admins can:
  - approve, reject or request more information (the owner is notified)
  - suspend a company with a reason: its jobs disappear, its team can't sign in, and students who applied are warned not
    to pay anyone
  - reactivate a suspended company
- **Risk center.**
  - **Alerts:** from job risk, user reports, hidden text in résumés, and a nightly Isolation Forest anomaly scan
    (02:00 Pakistan time) on account activity, such as failed sign-ins, burst applications and message volume.
  - **Actions:** "Restrict" (needs a reason) suspends the account or company; "False positive" and "Resolve" close the
    alert. There's a 14-day chart.
- **Support tickets (A7).**
  - **Triage:** every ticket is categorized, prioritized and sentiment-tagged on arrival, with similar past tickets,
    using the AI when a key is configured, otherwise a keyword model.
  - **Admins:** see a drafted reply; for fraud reports it tells the user not to pay. Admins edit it before sending, can
    correct the category (kept as feedback for triage), and assign tickets.
  - **Users:** never see the AI fields. If triage is unavailable, the ticket is still created and marked for manual
    triage.
- **Complaints and reports.**
  - **Reporting:** students and recruiters can report a job, company or person.
  - **Where a report goes:** it lands in complaints and puts a reported job up for review. Reports about money or
    harassment also raise a risk alert.
  - **Duplicates:** a second report from the same person isn't duplicated.
  - **Admins:** resolve complaints with a note, and the reporter is told.
- **Help & support pages** for students and recruiters: contact support, follow your tickets and replies, see your
  reports.
- **Hidden text in résumés:** white or tiny text and keyword stuffing are removed before parsing and raise an alert,
  and nothing else happens automatically.
- Contract: 100 → 119 endpoints (v0.9.0). The demo admin pages for these areas are now live.

## Found and fixed while testing the demo
1. **A fee demand written under "Requirements" disappeared.** When a job description is pasted, any prose under a
   requirements heading was mined for skills and then thrown away. A scammer's "must pay a registration fee… WhatsApp
   0300…" was dropped, so the risk check never saw it (the post was still held, but for weaker reasons). It also lost
   honest recruiters' closing paragraphs.
   **Fix:** such prose is now kept in the summary, so students see it and it gets risk-scored.
2. **A post held at risk 85 was labelled "Looks fine".** Held posts are now "Possible scam" when no specific pattern
   fires, and scam-like signals take priority over "Low-quality post".
3. **"Company account created 0.00014975694444444444 day(s) ago."** Now it reads "created today" or "N days ago".
4. **Model explanations quoted filler words** like "no" and "from"; they're filtered out now.

Each has a regression test.

## Demo accounts (password `Demo@12345`)
- Admin: sana.mirza@hiremind.example.com
- Scam company owner (Brightpath Careers Intl, verified, already has 2 held posts): placements@brightpath-jobs.example.biz
- Student: ayesha.khan@mail.example.com

## How to verify (≈ 15 minutes)
1. Merge PRs #4 → #8 → this one (or test on `phase-9`), then run `npm install`, `npm run seed` and `npm run dev:all`.
2. **Demo 1: a scam post.**
   1. Sign in as the Brightpath owner and go to Jobs → New job → Paste a job description. Paste a post that asks for a
      "registration fee" and gives a WhatsApp number, then Extract → tick the review box → Publish. It says the job is
      under review.
   2. As Ayesha, search for the title: it isn't listed.
   3. As the admin, open Job moderation. The post is "Held for review · Likely scam", with the fee and WhatsApp quoted.
      Click Suspend company, give a reason, and confirm.
   4. The Brightpath owner can no longer sign in, and Audit logs shows `company.suspend` with the reason.
3. **Demo 2: a support ticket.**
   1. As a student, open Help & support → Contact support and describe being asked to pay a fee.
   2. As the admin, open Support tickets. The ticket shows "Fraud report · Urgent". Use Draft reply, edit it, and press
      Send & resolve.
   3. The student sees the reply.
4. **Report:** on any job, click "Report this job". It appears in the admin's Complaints.
5. **Model card:** the top of Job moderation shows the blind-set precision and recall.

## Tests
- **AI service: 201 passed (+26).**
  - Fraud model: metrics on file match a fresh evaluation; training is deterministic and never sees the test split.
  - Quality bar on hand-written posts; employer-paid fees aren't flagged.
  - Salary outliers and duplicates; the discriminatory category; company risk reasons.
  - Isolation Forest scores outliers higher.
  - Ticket triage per category; a fraud reply says don't pay.
  - Hidden text is removed and reported.
  - The 3 new regression tests above.
- **API: 215 passed (+18).** They cover:
  - scam held / honest post live / AI down still publishes
  - the moderation queue and decisions with notes; hide → edit → re-check
  - company suspension effects; verification decisions; risk flags and Restrict
  - "the anomaly scan never suspends anyone"; résumé hidden text
  - ticket triage, corrections and replies; manual triage when the AI is down
  - reports and complaints; admin-only endpoints; failed sign-ins recorded
  - "done when: nothing was suspended without an admin action"
- **Web unit: 9 passed.**
- **Playwright: 48 passed (+5).** Both demo stories end to end, a job report reaching complaints, the risk center, and
  no demo labels on the live trust pages.

## Known issues / decisions needed
- **The fraud dataset is mostly synthetic** (templated posts) plus 70 hand-written ones. For the final report, quote the
  blind-set numbers; more real labelled posts would improve recall on new wording.
- **Thresholds are settings** (`MODERATION_HOLD_THRESHOLD=50`, `MODERATION_REVIEW_THRESHOLD=40`). Lowering the hold
  threshold catches more scams but holds more honest posts.
- **The nightly scan runs inside the API or worker process**; on a free host that sleeps, it runs when the host wakes up.
- **PRs #4–#8 are still open.** Merge them in order; this PR then shows only Phase 9.

## Next
Phase 10 · Analytics, fairness (A5), admin operations · **Milestone M4**.
