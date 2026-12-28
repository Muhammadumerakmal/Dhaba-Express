# Dhaba Express repository guide

- Follow `docs/spec.md`, `docs/plan.md` and `docs/tasks.md`. Preserve `docs/kitchen-workflow-decision.md`.
- Apply schema changes through Alembic. Validate races against isolated PostgreSQL and keep test, preview and production credentials separate.
- Keep environment files, credentials and recovery archives out of Git. Run existing tests and record actual evidence and skipped or blocked checks.
- Use the scoped instructions in `frontend/AGENTS.md` when editing Next.js.
- Master completion pass (2026-12-28): audit before changes, preserve working behavior/user work, implement/fix gaps with evidence, do not fake deployment or test results, and commit/push only reviewable non-secret changes.
