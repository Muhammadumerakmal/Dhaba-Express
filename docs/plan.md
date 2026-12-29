# Dhaba Express V1 implementation plan

> 29 December 2026: remove the in-app backup and restore controls and HTTP routes; keep existing operator tooling and audit history. Use public-domain dish photographs where a matching catalog photo is unavailable. Hosted verification and a separately managed database recovery strategy remain operational work.

## Completion brief design review

The clean `main` checkout started at `3c73fc4`. Customer ordering, role dashboards, inventory transactions, cash reconciliation, staff fulfillment, reports, isolated recovery and WebSockets already exist. `release-acceptance.md` records the evidence available for the prior release.

1. Persist auth sessions and lockouts, preserving JWT bearer authorization and safe browser renewal. Serialize concurrent updates in PostgreSQL.
2. Add SSE with persisted snapshots, reconnect and cleanup. Share provider HTTP resources through FastAPI lifespan.
3. Add opt-in sandbox payments, validated Cloudinary uploads and read-only MCP tools. Use existing checkout, catalog, order ownership and sales services.
4. Provide locked production containers and local PostgreSQL orchestration. Validate isolated PostgreSQL migrations and recovery. Verify Vercel frontend and API service routing and inspect hosted health only with the appropriate access.
5. Validate each feature with targeted tests, then run full backend, frontend, build, browser and release checks. Record current evidence and blockers in `tasks.md` and the release report.

This design was reviewed against the completion brief and `kitchen-workflow-decision.md`. Keep cash verification, physical status updates and the two-stove FIFO policy governed by that decision.

## Development Rule

The UI review covers the Next.js route tree, shared customer and operations components and FastAPI route and response contracts. The storefront will use the existing karahi photography, a forest-and-cream palette, terracotta accents and serif display headings. Keep catalog photography tied to stored dish images, group browsing controls on the menu, and reuse native dialogs and selects for keyboard and mobile behavior. Cart edits use the existing bag and API portion and option fields. Shared time displays derive from server timestamps and local reminders remain browser-scoped. Preserve authorization, checkout quotes and the approved kitchen workflow.

Follow the workflow:

Spec → Review → Design → Review → Tasks → Build → Validate

Complete one task at a time. Test each milestone before moving forward. Do not change approved specifications without updating the documentation first.

## Milestone 1 — Project Setup

- [ ] Create GitHub repository.
- [ ] Create frontend Next.js project.
- [ ] Create backend FastAPI project.
- [ ] Configure environment variables.
- [ ] Configure Git and .gitignore.
- [ ] Run frontend and backend successfully.

Validation: Both applications start without errors.

## Milestone 2 — Database and Authentication

- [ ] Configure PostgreSQL.
- [ ] Configure SQLAlchemy.
- [ ] Create database session management.
- [ ] Create user and staff models.
- [ ] Implement password hashing.
- [ ] Implement registration and login.
- [ ] Implement role-based authorization.
- [ ] Add database rollback and error handling.

Validation: Database, registration, login and authorization tests pass.

## Milestone 3 — Menu and Customer Ordering

- [ ] Create categories and menu models.
- [ ] Create admin menu management.
- [ ] Implement menu availability.
- [ ] Implement customization and extra pricing.
- [ ] Build customer menu pages.
- [ ] Build cart.
- [ ] Implement checkout.
- [ ] Validate quantities and order totals.

Validation: Customer can create a valid order and invalid orders are rejected.

## Milestone 4 — Inventory and Recipes

- [ ] Create ingredient models.
- [ ] Create recipe models.
- [ ] Build admin recipe management.
- [ ] Calculate ingredient requirements.
- [ ] Include portion sizes and extras in calculations.
- [ ] Block orders with insufficient stock.
- [ ] Deduct stock transactionally.
- [ ] Implement low-stock alerts.
- [ ] Restore stock only for eligible cancellations.

Validation: Inventory calculations and stock-restoration tests pass.

## Milestone 5 — Payments and Kitchen

- [ ] Implement cash payment methods.
- [ ] Implement payment verification.
- [ ] Implement order confirmation.
- [ ] Implement FIFO kitchen queue.
- [ ] Enforce maximum two preparing orders.
- [ ] Implement order status changes.
- [ ] Implement admin cancellation and rejection.
- [ ] Implement customer order modification rules.

Validation: Payment, queue, concurrency and cancellation tests pass.

## Milestone 6 — Delivery and Live Tracking

- [ ] Integrate map-based distance calculation.
- [ ] Implement configurable delivery fee.
- [ ] Implement maximum delivery distance.
- [ ] Keep pickup available outside delivery limits.
- [ ] Integrate Weather API.
- [ ] Implement delivery-time estimates and fallback.
- [ ] Implement WebSocket order updates.
- [ ] Build customer tracking page.

Validation: Delivery limits, estimates and live tracking tests pass.

## Milestone 7 — Admin, Reports and Final Validation

- [ ] Complete admin dashboard.
- [ ] Complete staff management.
- [ ] Implement reviews and moderation.
- [ ] Implement support tickets.
- [ ] Implement tax configuration.
- [ ] Implement required reports.
- [ ] Implement daily database backups.
- [ ] Implement admin-controlled restore.
- [ ] Review security and permissions.
- [ ] Run backend and frontend tests.
- [ ] Run complete end-to-end tests.
- [ ] Update README and deployment instructions.

Validation: All approved acceptance criteria pass.

## Milestone 8 — Notifications and Deployment

- [ ] Configure event-driven notification service.
- [ ] Implement in-app notifications.
- [ ] Email, WhatsApp and SMS notifications remain outside approved V1 scope; do not configure external messaging providers.
- [ ] Set up daily database backups.
- [ ] Configure environment variables for production.
- [ ] Deploy frontend to Vercel.
- [ ] Deploy the FastAPI API as the Python Service in the same Vercel project as the Next.js frontend; see `docs/deployment.md`.
- [ ] Set up domain and SSL.
- [ ] Final validation and sign-off.

Validation: Production deployment successful; all features verified in staging.

## Build Discipline

- Work on one task at a time.
- Read AGENTS.md, spec.md, plan.md and tasks.md before coding.
- Never modify tests just to make them pass.
- Do not add unapproved features.
- Update documentation when approved requirements change.
- Commit completed milestones separately.

## Current evidence checkpoint (2026-12-27)

The task checklist records 37 VERIFIED, 23 PARTIAL, 3 DEFERRED and 0 OPEN. Local validation on 2026-12-27 reports 78 backend tests passed and 6 skipped, 5 frontend tests passed, ESLint and TypeScript checks passed, and the production build passed. The new Vercel Services config, Python 3.12 entrypoint and FastAPI import compatibility check are prepared. Vercel CLI validation was unavailable, Python 3.12 was not installed locally, and the Vercel runtime itself was not executed. PostgreSQL concurrency, durable Vercel backup/restore, TCP WebSockets and browser acceptance remain blocked. No commit or push was made; `main` remains at `57f2f1e` and `master` remains at `2456fc1`.

## Final completion pass checkpoint (2026-12-28)

- Audited existing codebase and docs against the master completion prompt; preserved existing working behavior and `docs/kitchen-workflow-decision.md`.
- Fixed frontend production build blocker (`ManagementSection` type import in `operations-shell.tsx`).
- Local validation evidence: backend `pytest -p no:cacheprovider -q` => 93 passed, 7 skipped, 0 failed; frontend lint/tsc passed; frontend tests 5 passed; `next build` passed.
- Remaining blockers (external/access): live Vercel promotion from this session, direct production Neon migration/runtime verification, hosted browser acceptance, durable hosted backup/restore runtime, and real provider credentials for Maps/weather/Cloudinary live flows.
