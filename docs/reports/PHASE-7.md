# Phase 7 · Student AI: résumé analysis (C6), improvement (A4), recommendations (C7) · Dec 13, 2026

**Status: Complete** (branch `phase-7`, pull request open; built on Phase 6)

**"Done when" from the plan:**
- Same résumé, same rubric score: tested on all 15 seeded profiles and all 10 résumé files.
- No new numbers in rewrites: tested on all 15 profiles, plus a test where the AI tries to invent numbers.

## Delivered
- **Résumé analysis with a fixed 30-check rubric.**
  - **Seven sections:** contact, summary, experience, projects, skills, education, and formatting/ATS.
  - **Every failed check quotes what it found and how to fix it**, e.g. "“Worked on React dashboard components…” is vague".
  - **Fully deterministic:** the AI can't change a score.
  - **The ATS score comes from the uploaded file.** The parser now records the file's layout: whether it's a scan, how
    many columns, which standard headings it found, the bullet styles, characters it couldn't read, and length.
  - **Résumés typed into the profile get no ATS score.** The page says so and suggests uploading a file. The prototype
    showed a fixed score instead.
  - **Internships during a degree don't count as a gap.**
  - **Reports are cached per résumé version × parse × profile version.** Scores are also stored on the résumé, so the
    Résumés page and score history show real numbers.
- **Résumé improvement.**
  - **What you get:** three summary variants and rewrites of weak lines, built only from the student's own facts.
  - **Number guard:** any number that isn't in the résumé is replaced with `[number]`, including in AI-written text
    when a key is configured. A rewrite that names a skill the student doesn't have is dropped.
  - **Students edit before accepting.** Accept stays disabled while `[placeholders]` remain, and the server refuses
    them too. Accepting updates the profile straight away.
  - **Decisions are recorded** (accepted, edited or dismissed), so we can measure how useful the suggestions are.
  - **Tailor to a job:** missing keywords (add only if true), evidence lines to move up, and a summary for that job.
  - I removed the prototype's "estimated match after changes +4%": wording alone doesn't change the score.
- **Recommendations.**
  - Ranking starts from jobs similar to the profile (embedding search), then sorts by the cached match score, the
    student's city / work mode / target-role preferences, and their thumbs up/down.
  - Each pick shows why, e.g. "You have 5 of 6 must-have skills · In Lahore, one of your preferred cities".
  - Thumbs down hides that job from recommendations and lowers similar ones; thumbs up raises similar ones.
    Applied jobs are left out.
- **Career Assistant.**
  - **Readiness by direction:** average of the student's top 3 matches in each kind of role.
  - **A recommended direction** explained with a line from the student's own experience. The prototype had a fixed
    paragraph about Ayesha.
  - **Skill gaps,** each with how many points it adds on average and how many jobs it moves up a tier.
  - **What-if** uses the same matching engine, so the numbers are exact.
  - **A learning plan** ordered by jobs unlocked per week of effort.
- **Job Match Lab:** "Paste a job description" now uses the server's JD reader, the same one as the recruiter's job editor.
- **Student Overview is live:** résumé score and change, strong matches, career snapshot, top fix from the rubric,
  real profile completeness, picks and score history. The hard-coded "Backend Engineer (Node.js)",
  "78 +7" and "Summary is your lowest section (64)" are gone.
- **Weekly digest:** every Monday from 09:00 (Pakistan time), each student who allows it gets their top 3 picks as a
  notification and email, at most once a week. For testing, `POST /api/dev/digest` runs it now.

## Bugs found and fixed along the way
1. **Résumé bullets contained "(cid:127)".**
   - **Cause:** some PDFs use a symbol font for bullets, which the PDF reader can't decode. Those characters ended up in
     the parsed lines, then in profiles and rewrites.
   - **Fix:** they're cleaned out now and counted. The count feeds an ATS check, because recruiters' tracking systems
     can't read them either.
2. **The number checker missed figures with units ("9s", "420ms", "3x").**
   - **Affected:** the Phase 6 evaluation checker too, so an AI claim like "cut latency to 300ms" could have slipped
     through. Fixed for both.
3. **Pasted job ads put inline nice-to-haves under must-have.**
   - **Example:** "Nice to have: AWS, Jest" on one line, or "Kafka or Redis is a plus."
   - **Effect:** students' Match Lab scores looked lower than they should.
   - **Fix:** inline headings and "is a plus" sentences are recognised now, and requirements stated before any heading
     ("We need … TypeScript") are kept. The Phase 5 extraction benchmark still passes.
4. **A re-parsed file kept its old analysis.** Fixed: reports are now also keyed on when the file was parsed.
5. **Demo labels said Interviews and Messages arrive in Phase 7.** The plan puts them in Phase 8; corrected.

## How to verify (≈ 15 minutes)
1. Merge PRs #4 → #5 → #6 → this one (or test on `phase-7`). Run `npm install`, reinstall the AI packages
   (`services\ai\.venv\Scripts\python.exe -m pip install -r services\ai\requirements-dev.txt`), `npm run seed`,
   `npm run dev:all`.
2. **Upload → analysis:**
   1. Register a new student and upload a PDF résumé, then confirm it.
   2. Open Résumé Analysis. You get an ATS score, and Formatting lists what was measured in your file.
   3. Refresh: the score is identical.
3. **Accept a rewrite:**
   1. Sign in as ayesha.khan@mail.example.com and open Résumé Analysis → Experience. It says the "Worked on React
      dashboard…" line is vague.
   2. Go to Résumé Improvement → Experience & achievements. Accept is disabled on the line that has a `[placeholder]`
      until you fill it in.
   3. Accept the React dashboard rewrite.
   4. Back in Résumé Analysis, that check passes and the score went up.
4. **Recommendations:**
   1. Open Find jobs → Recommended. Each card shows its reasons.
   2. Click 👎 on one job. It disappears and stays gone after a refresh, but it's still under All jobs.
5. **Career Assistant:** click **What if?** next to a skill. The simulation shows exact before → after scores.
6. **Job Match Lab** → Paste a job description → Use sample → Analyze. Redis and AWS show as "nice".

## Tests
- **AI service: 131 passed (+51).**
  - Rubric: 30 checks, deterministic on 15 profiles and 10 files; the ATS checks detect a two-column layout, a scan,
    unreadable glyphs and missing headings.
  - Rewrites: no new numbers on 15 profiles; the AI path's number guard and skill check.
  - Recommendations: deterministic; thumbs up/down and applied jobs; preferences.
  - What-if equals the matching engine; the routes; the glyph and number fixes; inline job-ad headings.
- **API: 179 passed (+9).** They cover:
  - analysis caching and new reports after profile edits or a re-parse
  - layout facts used for the ATS checks
  - the student-only rule and a clear message when the AI is down
  - placeholders refused, and bullet rewrites applied to the exact line
  - thumbs up/down remembered, and applied jobs left out
  - career, Match Lab, tailor, the dashboard, and the weekly digest (opt-out respected, once a week)
- **Web unit: 9 passed.**
- **Playwright: 38 passed (+6).** The Phase 7 journey: upload → ATS score → same score after a refresh; a rewrite with
  placeholders disabled until filled, accepted, profile updated, analysis improved; recommendation reasons, and a
  thumbs-down that survives a reload; career what-if; Match Lab inline nice-to-haves; the live Overview.

## Known issues / decisions needed
- **No AI key:** rewrites come from templates. They're accurate and grounded, but plain. With a key, the AI writes them
  and the number guard and skill check still apply.
- **The analysis reads your profile, not the raw file.** That's what recruiters see and what matching uses; the file is
  used only for its layout (the ATS checks). So accepting a rewrite improves the score straight away.
- **The learning plan** has hand-written steps for 15 common skills; other skills get a generic three-step plan.
- **"ATS score" is HireMind's own measure** of how readable the file is, not an industry standard. The page says so.
- **PRs #4, #5 and #6 are still open.** Merge them in order; this PR then shows only Phase 7.

## Next
Phase 8 · Natural-language search (C8), talent pool (A9), interviews (A1), messages · **Milestone M3**.
