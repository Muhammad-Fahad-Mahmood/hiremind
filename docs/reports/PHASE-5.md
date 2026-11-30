# Phase 5 · JD understanding (C2) + matching (C4) · Milestone 2 · Dec 5, 2026

**Status: Complete** (branch `phase-5`, pull request open; built on Phase 4)

## Delivered
- **Matching (C4) moved to the AI service.** The prototype's explainable formula was ported to Python and checked against
  the prototype on all 195 seeded candidate × job pairs. Every component score, skill status and evidence line is
  identical. Every component now also carries a written reason (e.g. "5 of 6 must-have and 2 of 5 nice-to-have skills
  covered", "1.5 years (internships count half) vs 1 required").
- **The two prototype weaknesses are fixed**, in the AI service and in the browser's backup copy:
  - A candidate missing half or more of the must-have skills is capped at 64 (Weak). Before, they could reach "Possible".
  - A likely overqualified candidate (e.g. 1+ years for an internship) is capped at 79. Before, they could reach "Strong".

  These change 18 of the 195 seeded scores, all downwards.
- **Scores are cached** per profile version and job version. Any edit to a profile or a job makes its old scores invalid.
  A background re-score queue recomputes them and tells open browser tabs to refresh. If the AI service is down, the
  browser uses its identical copy of the formula, so pages never break.
- **Job description understanding (C2) in the job editor:**
  - **Paste a job description**: the AI pulls out must-have and nice-to-have skills, years of experience, education,
    seniority, work mode, location, responsibilities and focus areas.
  - **Generate with AI**: writes a first draft from a title, seniority and a few notes. Skills named in the notes win; for
    example, "PostgreSQL" stops the template adding MongoDB.
  - **Bias and quality check as you type**, with a larger lexicon (gender, age, marital status, religion, appearance,
    hype words, gendered pronouns, "native speaker"…). Wording marked **Not allowed** blocks publishing. The server
    enforces this too, so it can't be bypassed.
  - **Talent pool preview**: how many students who opted into the talent pool would be Strong or Possible matches.
    It returns counts only, never names.
  - **Confirm requirements before publishing.** Candidates are matched against them, so the recruiter ticks
    "I've reviewed these requirements". Changing the requirements, or duplicating a job, needs confirming again.
- **Embeddings and vector search** (`/v1/embed`, in-memory nearest-neighbour index) for recommendations (Phase 7) and
  natural-language search (Phase 8). A built-in embedder works with no download. The better bge-small model is an
  optional install.
- Contract: 57 → 62 endpoints.

## Results: resume parsing (C1, Phase 4 fixtures, rule-based, no AI key)
| Fixture | Layout | Name · email · phone | Skills | Roles (title, company, dates) | Education |
| --- | --- | --- | --- | --- | --- |
| 01_single_column.pdf | Classic | ✓ | ✓ | ✓ 2/2 | ✓ + CGPA |
| 02_two_column.pdf | Sidebar, two columns | ✓ | ✓ | ✓ 2/2 | ✓ |
| 03_basic.docx | Word | ✓ | ✓ (incl. unknown skills kept) | ✓ 2/2 | ✓ |
| 04_tables.docx | Word, all in tables | ✓ | ✓ | ✓ 2/2 | ✓ |
| 05_scanned.pdf | Image only (OCR) | ✓ | ✓ | ✓ 1/1 | ✓ |
| 06_fresh_graduate.pdf | No experience | ✓ | ✓ | — (none) | ✓ + CGPA, 2 projects, 1 cert |
| 07_multi_page.pdf | 2 pages, 4 roles | ✓ | ✓ | ✓ 4/4 | ✓, 2 certs |
| 08_unusual_headings.pdf | "Professional Journey", "Toolbox" | ✓ | ✓ | ✓ 2/2 | ✓ |
| 09_dates_variety.pdf | 03/2022, Sept 2020, "2019 to 2020" | ✓ | ✓ | ✓ 3/3 | ✓ 2 degrees |
| 10_plain_unstructured.pdf | Paragraphs, no sections | ✓ | ✓ | ✓ 2/2 (from sentences) | ✓ |

## Results: job description extraction (C2, rule-based, no AI key)
All 13 seeded jobs, written out as job-description text in three different heading and bullet styles, then extracted
back. P = precision (how many extracted skills are right), R = recall (how many of the real skills were found).

| Job | Must/nice | Must P | Must R | Nice P | Nice R | Years |
| --- | --- | --- | --- | --- | --- | --- |
| Software Engineer – Backend (Node.js) | 6/5 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| Frontend Engineer (React) | 5/4 | 1.00 | 1.00 | 0.80 | 1.00 | ✓ |
| Senior DevOps Engineer | 5/3 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| Data Analyst – Operations | 3/2 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| QA Automation Engineer | 4/3 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| Full Stack Developer (MERN) | 5/3 | 1.00 | 1.00 | 0.75 | 1.00 | ✓ |
| Junior Machine Learning Engineer | 4/3 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| Backend Developer (Python/Django) | 5/3 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| Associate Software Engineer | 3/3 | 1.00 | 1.00 | 0.75 | 1.00 | ✓ |
| Mobile Developer (Flutter) | 4/2 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| Cloud Support Engineer | 3/3 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| Software Engineer Intern | 2/3 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| Node.js Developer | 5/3 | 1.00 | 1.00 | 1.00 | 1.00 | ✓ |
| **Average** | | **1.00** | **1.00** | **0.95** | **1.00** | 13/13 |

Plus 3 messy real-world-style job descriptions (all pass): a Pakistani-style ad with no headings ("Required Skills:",
"1-2 years"); a paragraph-style ad with "What we're looking for" and "Bonus points"; a remote senior role with mixed
bullet characters. The lower nice-to-have precision comes from extra skills found in nearby lines (e.g. a degree subject).
**Caveat:** the 13 seeded jobs were written by me, so these numbers are an optimistic upper bound. Real job descriptions
from employers are the honest test; Phase 11's evaluation should use a set of real JDs.

## How to verify (≈ 15 minutes) — Milestone 2 demo
1. Merge PR #4 (Phase 4 into main), then this PR. Run `npm install`, reinstall the AI packages
   (`services\ai\.venv\Scripts\python.exe -m pip install -r services\ai\requirements-dev.txt`), then `npm run seed` and
   `npm run dev:all`.
2. **Create a job with AI:** sign in as bilal.ahmed@nexora.example.com → Jobs → Create job → **Paste a job description**
   (any real ad) → **Extract requirements**. Review the chips, type "young" or "male candidates only" in the summary to see
   the bias checker, remove it, tick **I've reviewed these requirements** → **Publish**.
3. **Generate with AI**: Create job → Generate with AI → Generate draft. Without a key it's a template draft and says so.
4. **Watch scores change:** sign in as a student, open a job where Docker is a missing must-have and note the score. Add
   "docker" in Profile → Skills, go back: the score goes up and "Missing must-have: Docker" disappears.
5. **Evidence:** as the recruiter, open a candidate → **Match breakdown**. Each component and matched skill shows where it
   came from.

## Tests
- AI service: 60 passed (+18). They cover matching parity with the browser engine on all 195 pairs; reproducing the
  prototype except the 18 capped pairs; both fixes; evidence on every component; batch and embedding mode; JD extraction
  on 13 + 3 job descriptions; the bias lexicon; template generation; embeddings and vector search.
- API: 159 passed (+8). They cover cached student scores; re-scoring after profile edits with a live notification; null
  scores when the AI is down; applicant scores for recruiters; publishing blocked by discriminatory wording and by
  unconfirmed requirements; re-confirmation after requirement changes; JD endpoints and permissions; talent pool counts
  (opted-in students only).
- Web unit: 9 passed. The two former "todo" tests for the prototype's weaknesses now pass as real tests.
- Playwright: 21 passed (+4 Milestone 2 journeys). These caught two real bugs, fixed in this phase:
  - Adding skills quickly could lose one, because overlapping profile saves overwrote each other. Saves now run in order,
    each starting from the latest saved profile.
  - A score computed for an older profile could be shown after newer edits. Scores are now accepted only for the current
    profile version.

Also fixed: the API's shared limit of 300 requests per minute per network address was reached by the full test run on CI.
A whole university lab behind one address could hit it the same way. It is now configurable (`API_RATE_LIMIT`, default 600).

## Known issues / decisions needed
- **Semantic fit** still uses the prototype's focus-area overlap by default, because it is explainable and reproducible.
  Switching it to embedding similarity is one setting (`SEMANTIC_MODE=embedding`). The 0–100 conversion for that mode is
  a guess until Phase 11 has labelled data to calibrate it, so I haven't made it the default.
- **The bge-small model download is untested.** This sandbox blocks the download; on your machine it downloads once
  (optional). The built-in embedder is what's tested and used by default.
- Without an LLM key, "Paste a job description" and "Generate with AI" use rules and templates. They work, but the
  wording of generated drafts is basic.
- PR #3 was merged into `phase-3` instead of `main`. PR #4 brings Phase 4 into `main` and needs merging first.

## Next
Phase 6 · Recruiter AI (C5) + pipeline · Dec 6.
