# Phase 11 · Testing, hardening and AI evaluation · Milestone M5 (part 1) · Dec 17, 2026

**Status: Complete, with one step left for you:** the evaluation labels were drafted by Claude and need your review (about
2–2½ hours, see "Your part" below). Branch `phase-11`, pull request #11.

**"Done when" from the plan:**
- **No open critical bugs.** Testing found 14 real bugs, including a data-loss bug in interview rescheduling, an
  asymmetric gender rule in the bias check, and a prompt-injection path into explanations. All are fixed and each has a
  test (list below). No known critical bug is open.
- **Every core AI feature has a reported number against its target.** C1–C8 and A6 are reported in
  [AI-EVALUATION.md](AI-EVALUATION.md). The first run missed two targets (ranking and search); both now meet their
  targets on a confirmation set the fixes were never tuned on. The numbers also show on the admin **AI operations** page.

**Reports for the PM:** [AI-EVALUATION.md](AI-EVALUATION.md) (AI evaluation) and [TEST-REPORT.md](TEST-REPORT.md)
(journeys, RBAC, security checklist, load test, accessibility).

## Delivered

### AI evaluation (`services/ai/eval/`)
- **Datasets** (deterministic generator, `make_datasets.py`):
  - 30 resumes in 6 layouts: single- and two-column PDF, DOCX paragraphs and tables, plain PDF with unusual headings,
    and scanned PDFs.
  - 15 job descriptions in 5 writing styles.
  - 10 jobs × 12 candidates, graded 0–3 from a rubric written before any output was seen. They include keyword stuffers
    and people who did the work but didn't list the skill.
  - 25 recruiter searches, 60 skill spellings, and 220 resume-analysis cases.
  - A **confirmation set** with a new seed and new hand-written JDs and queries, written after the first run and before
    any fix.
- **Harness** (`run_eval.py`):
  - The targets are fixed in the file header.
  - Baselines: TF-IDF and embeddings-only. Ablation: each ranking component removed, and the caps removed.
  - An independent claim checker for explanations, plus a "guard test" in which a fake model injects 5 kinds of
    unsupported claim.
  - CI runs it on both sets on every pull request and fails if a target is missed.
- **Review kit:** `REVIEW.md`, six CSV sheets (relevance is graded blind, with opaque ids), and `review.py` to score
  agreement (weighted κ) and adopt your labels.
- **Prompt-injection suite** (`tests/test_prompt_injection.py`, 34 tests), using an "obedient" fake model.

### What the evaluation changed in the product
- **Matching engine 2.1 (Python, plus the identical browser copy):** a skill shown in a role title, experience line or
  project counts in full whether or not it's listed. A skill only listed under Skills, with nothing that shows it, earns
  0.75. Ranking P@5 went from 0.84 (below the TF-IDF baseline) to 1.00, and keyword stuffers dropped from rank 4.8 to 7.4.
  Stored match scores re-compute automatically (the cache is keyed to the engine version).
- **Explanation guard 1.1:** a claim must name only skills found in the evidence, and only employers found in the cited
  evidence. Dates are no longer read as numbers. Instruction lines ("ignore previous instructions…") are never evidence
  and are never sent to a model. Injected unsupported claims caught: 51% → 100%, with every valid claim kept.
- **Parsers and search:**
  - Skills are found longest-match first, so "Tailwind CSS" is no longer also "CSS", nor "Spring Boot" also "Spring".
  - New JD headings: "What you'll need", "Minimum/Preferred qualifications".
  - New patterns: MERN/MEAN, Go/Golang, NLP-style acronyms, and "bachelor's degree".
  - SOLID and REST are matched only when written in capitals.
  - "remote" is no longer read as a city, and "analysts" maps to the data role.
- **Bias check:** gender rules are now symmetric. "Male candidates only" was blocked but "Female candidates preferred"
  and "Women only" were not. Any gender requirement or preference now blocks publishing; neutral mentions don't, for
  any gender.
- **JDs:** instructions aimed at an AI are removed and reported to the recruiter.

### Frontend hardening
- **Code-splitting per panel:** the first load is 310 KB (99 KB gzipped) instead of 1.24 MB.
- **Accessibility:** 0 serious or critical WCAG 2.1 AA violations (axe-core) on all 55 pages, down from about 480. Text
  colours were darkened to 4.5:1, every icon button, select, slider and checkbox has a name, and toasts are announced.
  In blind review, screen-reader labels use the blinded name too.
- **360 px:** nothing on any page is wider than a 360 px phone.
- **Keyboard Kanban:** cards are focusable, Shift+← / Shift+→ moves a card one stage (rejecting still asks for a
  reason), and the stage menu is reachable on desktop.
- **Error states:**
  - **Error boundary:** a crashing page shows a recovery message instead of a blank screen. After a redeploy it offers a
    reload.
  - **Load-failure banner:** when data can't be loaded because of a network or server error, a banner with Retry
    appears. Before, empty lists made it look as if you had nothing.
- `e2e/quality.spec.js` checks all of this on every page.

### Backend hardening
- **Security checklist** (`test/security.test.js`, 12 tests): headers, CORS, rate-limit headers, oversized or
  malformed bodies, NoSQL operator injection, prototype keys, disguised executables, and path-traversal file names.
- **Request guard:** operators (`$ne`, `$where`, `__proto__`) are rejected on every request. The simple query parser is
  on, and repeated query keys are joined into one comma list.
- **Dependencies:** `npm audit` 0 (was 9 production advisories, 2 critical) and `pip-audit` clean.
  - Upgraded: Mongoose 9, Zod 4, React Router 7, BullMQ 6, Vite 8, Vitest 5.
  - Zod 4 fills `.default()` values inside `.partial()`, so a reschedule would have cleared the interview panel and
    reset the duration. `patchOf()` prevents that, and there's a regression test.
- **RBAC matrix:** 36 routes × 7 roles = 252 checks (was 84), all passing.
- **Indexes:** `src/scripts/explain.js` checks 16 frequent queries with `explain()` on real MongoDB in CI. Four compound
  indexes were added (company calendar, thread messages, company audit log, open risk flags).
- **Load test:**
  - `load/k6-smoke.js` runs on your machine with k6.
  - `load/autocannon.mjs` runs the same scenario in CI against real MongoDB, and the step fails on more than 1% errors.
  - The test found a stampede: concurrent requests for the same matches each called the AI service. They now share one
    call.
- **Six end-to-end workflows (W1–W6)** are Playwright journeys. W2 and W3 are new in `e2e/workflows.spec.js`.

## Bugs found and fixed in this phase

| # | Severity | Bug | Found by |
|---|---|---|---|
| 1 | **High** | Rescheduling an interview could clear its interviewer panel and reset duration, type and mode (Zod 4 defaults inside `.partial()`) | API test after the upgrade |
| 2 | **High** | Bias check blocked "male" but not "Female candidates preferred" / "Women only" | W3 journey |
| 3 | **High** | An instruction in a resume became explanation evidence, so a model could cite it to say "100/100" | Prompt-injection suite |
| 4 | **High** | 2 critical and 7 other advisories in production dependencies | npm audit |
| 5 | Medium | Keyword-list candidates outranked people who did the work (ranking below the TF-IDF baseline) | AI evaluation |
| 6 | Medium | Explanation guard let invented skills and employers through; dates passed as numbers | AI evaluation (guard test) |
| 7 | Medium | Engine 2.1 briefly counted a skill named inside an AI instruction as "shown in work" | Prompt-injection suite |
| 8 | Medium | Search: "remote" read as a city; MERN, Go, NLP, "bachelor's" missed; "Spring" inside "Spring Boot" | AI evaluation |
| 9 | Medium | JD parser missed "What you'll need" / "qualifications" sections; "Solid experience" read as SOLID | AI evaluation (confirmation set) |
| 10 | Medium | Too-large or wrongly encoded request bodies returned 500 instead of 413/415 | Security test |
| 11 | Medium | Query strings could carry MongoDB operators into some admin filters | Security review |
| 12 | Medium | Concurrent match requests each re-scored the same pairs through the AI service | Load test |
| 13 | Low | No error boundary (a crash blanked the app); failed loads looked like empty lists | Error-state audit |
| 14 | Low | ~480 accessibility violations; three pages wider than a phone | axe scan, 360 px check |

Also fixed: a CI step that piped through `tee` could pass even when its script failed (now `pipefail`), and the test mocks
and e2e checks were updated for engine 2.1.

## Your part (please)

1. **Review the labels** (~2–2½ h; a classmate on `relevance.csv` too, if possible). Instructions are in
   `services/ai/eval/REVIEW.md`. Then run `eval/review.py score --apply` and `run_eval.py --tag human`, and send me the
   output (or the filled CSVs) so I can put the human-checked numbers into AI-EVALUATION.md.
2. **After merging, run `npm install` again** (dependencies were upgraded). **Node 20.19+ or 22** is now required
   (Vite 8, Mongoose 9). Then `npm run seed`, because cached match scores re-compute with engine 2.1.
3. **Optional:** install k6 and run `k6 run load/k6-smoke.js` against your machine (start the API with `API_RATE_LIMIT=100000`).

## Not done / known limits

- **Labels aren't human-reviewed yet**, so the numbers are provisional (see AI-EVALUATION.md §5 for the evaluation's limits).
- The evaluation ran without an LLM (no key). With a key, run `run_eval.py` again; the same targets apply.
- k6 itself couldn't be installed here (binary downloads are blocked), so CI runs the same scenario with autocannon.
- FerretDB, the local test database, locks up under concurrent writes and can't produce query plans. The load and index
  numbers come from CI's real MongoDB.
- The ONNX embedder (optional) wasn't evaluated. Semantic fit still uses focus areas by default.
