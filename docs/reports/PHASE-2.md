# Phase 2 · Auth, roles, profiles, companies, files · Dec 2, 2026

**Status: Complete** (branch `phase-2`, pull request open for review)

## Delivered
- **Real sign-in for all three panels.** Register (students), sign in, sign out, sign out everywhere, email verification,
  forgot/reset password, and invite-only joining for company teams. Passwords hashed with argon2id. Short-lived access token
  kept in memory plus a rotating refresh cookie; reusing an old refresh token revokes the whole session (theft detection).
  Sign-in attempts are rate-limited; suspended and banned accounts are refused with a clear message.
- **Roles and permissions.** Student, Super Admin, and four company roles (Owner, Recruiter, Hiring manager, Interviewer).
  Every API route checks a named permission, and company data is scoped to the user's own company. Each panel only opens for its role;
  signed-out visitors are sent to sign in and returned to the page they wanted.
- **Student profile and settings live.** Profile edits save to MongoDB. Skills pass through the AI service's normalizer
  (e.g. "k8s" → Kubernetes, "ReactJS" → React); unknown skills are kept and queued for admin review. Settings: change password,
  sign out everywhere.
- **Company and team live.** Owners edit the company profile and logo, invite teammates by email, change roles and remove members.
- **Admin users and audit live.** Search and filter all users, suspend/ban/reactivate with a reason, read-only impersonation
  (shown as a banner, always audited), and a searchable audit log of every sensitive action.
- **Secure file uploads.** File type checked by content (not just extension), size limits, private storage, signed download links that expire.
- **AI service.** Skill taxonomy (378 skills with aliases) and `POST /skills/normalize`.
- **API contract** grew from 2 to 34 endpoints (`packages/contracts/openapi.json`, browsable at `/api/docs`).

## Pages now live
6 of 32 existing pages (Student profile, Student settings, Recruiter company, Recruiter team, Admin users, Admin audit log)
plus 6 new account pages (sign in, register, verify email, forgot password, reset password, accept invite).

## How to verify (≈ 20 minutes)
1. `git checkout phase-2 && npm install`, then add the new auth lines from `apps/api/.env.example` to your `apps/api/.env` (the defaults work locally).
2. `npm run seed`, then `npm run dev:all`.
3. Open http://localhost:5173 and sign in as **ayesha.khan@mail.example.com / Demo@12345** → Student panel. Open Profile, add the skill
   `k8s` → it is saved as **Kubernetes**. Reload: it's still there.
4. Sign out. Register a new student. The API console prints a verification email with a link; open it → the "verify your email" banner disappears.
5. Sign in as **bilal.ahmed@nexora.example.com** → Recruiter panel. Team → Invite member. Open the invite link from the API console in a
   private window, set a name and password → the new member lands in the Recruiter panel and appears in the team list.
6. Sign in as **sana.mirza@hiremind.example.com** → Admin panel. Users → suspend a student with a reason. Try signing in as that student
   → refused with a "suspended" message. Audit log shows `user.suspended`. Reactivate.
7. While signed in as a student, change the address to `#/admin` → you're sent back to the Student panel.

## Tests
- API: 120 passed (auth flows, token rotation and reuse, RBAC matrix, company scoping, profiles, files, admin, audit), run against a MongoDB-compatible database
- AI service: 15 passed (incl. taxonomy normalization and look-alike block-list)
- Web unit: 6 passed, 2 todo
- Playwright: 11 passed — signs in as each role and opens every page (48), plus journeys: role routing, return-after-sign-in,
  register → verify → edit profile, team invite → join, admin suspend → refused sign-in → audit → reactivate,
  forgot → reset password, blocked protected-attribute search
- CI now runs the end-to-end suite against the full stack (MongoDB 7, API, AI service, web).

## Known issues / decisions needed
- **Taxonomy size:** 378 skills against the 1,000 planned. The unmapped-skills queue will show which to add; it grows again in Phase 4.
- **Storage:** uploads are tested on local disk; the S3/MinIO path is written but untested until deployment (Phase 12).
- **Recruiter Settings** stays on mock data until notifications go live in Phase 3.
- The old mock journey "student applies → recruiter sees it" was removed; Phase 3 restores it on the real API.
- **Production secrets:** before any deployment set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `FILE_URL_SECRET`; the API refuses
  to start in production with the dev defaults.

## Next
Phase 3 · Jobs, applications, notifications (Milestone 1) · Dec 3.
