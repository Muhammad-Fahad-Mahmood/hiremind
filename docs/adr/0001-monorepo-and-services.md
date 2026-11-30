# ADR-0001: Monorepo with a separate Python AI service

Date: 2026-11-30 · Status: accepted

## Context
The blueprint requires React + Express + MongoDB, plus NLP/ML capabilities (parsing, embeddings, ranking, classifiers)
whose mature libraries are in Python. The build runs in daily sessions that must pick up exactly where the last one stopped.

## Decision
- One Git repository with npm workspaces: `apps/web`, `apps/api`; Python service in `services/ai`; API contract in `packages/contracts`.
- The browser only talks to Express (`/api/*`). Express calls the AI service with an internal key (`aiClient` is the only caller).
- The web app keeps the prototype's UI and gets data through `src/api`, which routes each module to a mock or live adapter,
  so the full product is visible from day one and pages go live module by module.
- `docs/PROGRESS.md` is the handoff file between sessions.

## Consequences
- Two runtimes to run locally (`npm run dev:all` starts both). CI runs separate jobs for each.
- The seed script reads the prototype data from `apps/web/src/data`, so demo data and UI stay consistent.
