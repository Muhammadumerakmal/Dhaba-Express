# Dhaba Express V1 release acceptance

**27 December 2026 · NOT READY FOR PRODUCTION**

Release validation used GitHub `main` at `a66bdba4ad2796c6af140c3732fd1c9e90a7298d` plus the local release fixes. The production probes used public pages and read-only API requests. All order, payment, inventory, review, and recovery test data was synthetic.

## Deployment

- At the start of release validation, the checkout fast-forwarded from `87c89ed` to GitHub `main` at `a66bdba`. GitHub reported successful Vercel checks on that revision for the frontend project `dhaba-express` and the API project `dhaba-express-jc45`. [GitHub commit](https://github.com/Muhammadumerakmal/Dhaba-Express/commit/a66bdba4ad2796c6af140c3732fd1c9e90a7298d)
- The production storefront returned 200 in Chrome and loaded seven dishes from the named production API. Chrome observed no loopback API request. Admin, kitchen, and staff sign-in pages rendered. The API health response was 200 and its readiness implementation checks the orders table. The menu returned three categories and seven foods. [Production storefront](https://dhaba-express.vercel.app/) · [Production API](https://dhaba-express-jc45-seven.vercel.app/health)
- The API reported `delivery_enabled=false` and `weather_estimates_enabled=false`. Preflight for the production storefront returned 200 and the expected origin. An unrelated origin returned 400 with no allow-origin header. Anonymous requests to staff tasks, admin statistics, and kitchen queue returned 401.
- The tracked Vercel configuration passed instance validation against the public Vercel JSON schema. This check covers the local file's structure. [Vercel JSON schema](https://openapi.vercel.sh/vercel.json)
- Vercel returned 403 for deployment metadata without authenticated project access. GitHub check URLs identify the frontend and API deployment records. The exact alias-to-SHA mapping, project roots, environment names, runtime duration, and activation state of this release's changes remain unverified. The tracked root contains `frontend/` and `backend/`. The nested gitlink identifies a separate tree. Root `vercel.json` has an example hostname for the optional combined Services routing. Confirm the live project mode in Vercel before authorizing a deploy. [Frontend check target](https://vercel.com/professionalworking-4a9a6027/dhaba-express/6n5VzEAv2yGXMG4djhMigUNz9axB) · [API check target](https://vercel.com/professionalworking-4a9a6027/dhaba-express-jc45/3SovPPZHX8wsmMbtPvPc2ML3wFj8)

## Application acceptance

| Application | Result | Evidence and remaining scope |
|---|---|---|
| Customer | PASSED locally | Chrome rendered the API-backed menu and dish details, selected a large portion and an extra, added to bag, checked the sign-in guard, registered, signed in, placed pickup checkout, tracked the order, opened history, and submitted an eligible review after completion. The checkout test discarded the first successful response and verified that the retry produced one order. |
| Admin | PASSED locally | Chrome verified live dashboard statistics, order handoff, catalog, availability, ingredient inventory, recipes, staff creation, cash permission denial, review moderation, ticket reply/status, reports and PDF/XLSX downloads, backup configuration status, tax settings, and logout. The four-role authorization matrix and the configured admin backup and restore drill passed through the API. |
| Kitchen | PASSED locally | Chrome started the oldest eligible order, started a second, saw the remaining start action disabled, recovered from a simulated disconnect, marked cooked and ready, and verified persisted state. The board uses HTTP refresh and polling. |
| Staff | PASSED locally | Chrome used the staff portal, opened assigned order details, started and completed a pickup task, recorded cash with permission, and found the task in history. The administrator recorded final pickup. |
| Responsive UI | PASSED locally | Viewports were 1440, 820, and 390 CSS pixels. Chrome passed 120 route/viewport checks across 40 routes, including 29 operations routes. It checked overflow, broken images, uncaught errors, keyboard skip navigation, the menu loading state, empty cart behavior, and recovery from a failed menu fetch. The assignments page overflow was fixed and retested. |
| Hosted staging | BLOCKED | A Vercel preview with isolated Neon data and synthetic users is required to repeat the browser workflows in the hosted environment. |

## Backend, PostgreSQL and security

- The backend suite covers customer-only checkout, advance-cash eligibility, cash authorization and replay, stock quantity adjustments, nonnegative stock, inventory rollback, cancellation before and after preparation, order modification restrictions, admin cancellation and rejection, role scoping, and immutable receipt audit actors. Kitchen timers remain estimates.
- Checkout now passes a customer-scoped `Idempotency-Key`. The database serializes the retry before stock reservation and stores a unique scoped key. An identical replay returns the existing order. A different order payload with the same key returns 409. Existing callers can omit the header. The checkout page holds the key for retries on the current checkout page.
- Local PostgreSQL 17.12 ran Alembic through `f21b6f22a041`, checked the ORM catalog and relationships, and exercised concurrent order creation, stock deduction and restoration, FIFO and stove locks, and duplicate cash requests. The guarded round trip downgraded and upgraded an empty generated test schema. A local PostgreSQL connection does not satisfy the direct TLS Neon gate.
- Auth review covered Argon2, HS256-only verification, required JWT claims, expiry, current-account RBAC, admin and kitchen access, cash permissions, input validation and sanitized errors. SQLAlchemy queries bind user input. React uses escaped text for user content. The application exposes no file-upload route. Validate preview project secrets and rate-limit configuration with project access.
- The initial Python dependency scan reported advisories in `python-jose` and `ecdsa`, plus archived `rsa`. The local candidate replaces that dependency chain with locked PyJWT 2.15.1. Token claims and the configured algorithm are preserved. The follow-up audit reported no known vulnerabilities or adverse project statuses in 46 runtime Python packages. The npm production audit reported zero advisories. [PyJWT API](https://pyjwt.readthedocs.io/en/stable/api.html)

## Backup and recovery

- The isolated PostgreSQL drill used separate source and restore databases, a workspace artifact directory for synthetic data, and PostgreSQL client tools. It checked catalog history, archive checksum and format, tamper rejection, exact target confirmation, nonempty-target refusal, matching table counts and restored relationships. It also checked that retention preserves an older archive when its replacement is corrupt and deletes the expired generation after verification succeeds.
- `BACKUP_RETENTION_DAYS` enables rotation for the existing scheduled-host CLI. The CLI verifies the replacement from storage before pruning. The backup endpoints remain admin-only and audit create, restore, and failure outcomes. The local-filesystem service rejects Vercel Function environments.
- Private Blob storage is **PROVISIONED**. Vercel reported `dhaba-express-backups` active in `iad1` and connected its credential to Production only. A synthetic file uploaded through the private Blob CLI, downloaded successfully and matched its original SHA-256 checksum. The probe expires after one day. Daily scheduling, the worker, durable job state and an isolated Neon restore through the hosted backup path remain **BLOCKED**.
- A separate configured admin API drill verified backup history, staff denial, exact confirmation, restore of linked orders and assignments, and source audit entries.

## WebSocket and polling

- Locked `wsproto` 1.3.2 ran over TCP using Uvicorn. The test checked authentication, order ownership, rejection of administrative and kitchen tokens, origin restrictions, kitchen-driven customer updates, disconnect cleanup, and persisted recovery on reconnect.
- Browser acceptance forced the customer socket closed and observed the ready-to-picked-up transition through HTTP polling. Kitchen recovery exercised its HTTP board fallback.
- The production unauthenticated WSS request returned 403. Authenticated Vercel WSS and recovery after the configured Function timeout are **BLOCKED** pending the isolated preview. Vercel's current documentation describes WebSockets on Fluid compute and connection closure at the configured Function duration. [Vercel WebSocket docs](https://vercel.com/docs/functions/websockets)

## Test counts

| Check | Status | Count or result |
|---|---|---|
| Backend on isolated SQLite, Python 3.12 | PASSED | 84 passed, 0 failed, 5 skipped. |
| PostgreSQL-specific cases excluded from the SQLite run | BLOCKED on SQLite | Four PostgreSQL tests and one backup/restore test were skipped in that run. |
| Backend on isolated local PostgreSQL, Python 3.12 | PASSED | 89 passed, 0 failed, 0 skipped. |
| Direct Neon PostgreSQL | BLOCKED | The saved connection was rejected by the guard before a database connection. It used a pooled host and a database name without the `_test` suffix. |
| Frontend unit tests | PASSED | 5 passed, 0 failed, 0 skipped. |
| ESLint, TypeScript, production build | PASSED | All three checks exited successfully. |
| Public production smoke | PASSED | Chrome storefront/menu and three role sign-in pages, plus API health, feature flags, CORS and anonymous boundary checks. |
| Chrome on migrated local PostgreSQL, Python 3.12 | PASSED locally | Four role workflows passed against migrated local PostgreSQL. Chrome passed 120 route/viewport checks and targeted admin and accessibility checks. |
| Vercel preview workflow, authenticated WSS timeout, durable scheduled backup | BLOCKED | No preview or hosted recovery infrastructure was available for verification. |

## Remaining external actions

1. Create a clean Neon project or branch with its own compute endpoint and an empty `dhaba_release_test` database. Give a test role permission to create schemas there. In Neon **Connect**, select that compute, database, and role. Turn **Connection pooling** off. Store the direct connection in ignored `backend/.env.neon-test` or inject it through the QA runner as `DHABA_TEST_DATABASE_URL`. Use a host without `-pooler`, URL-encoded credentials, and `?sslmode=require&channel_binding=require`. Keep libpq routing overrides unset. From `backend/` run `uv sync --locked` and `uv run pytest -p no:cacheprovider --require-neon -q -rs --tb=short`. [Neon direct connections](https://neon.com/docs/connect/connection-pooling)
2. Provision separate empty `dhaba_backup_test` and `dhaba_restore_test` databases in isolated Neon with direct TLS URLs. Give the recovery role access to the recovery database only. Set `DHABA_BACKUP_TEST_SOURCE_URL`, `DHABA_BACKUP_TEST_RESTORE_URL`, and `DHABA_BACKUP_TEST_DIRECTORY` in the guarded test runner. Use matching `pg_dump` and `pg_restore` on PATH and run `uv run pytest -p no:cacheprovider -q tests/test_backup_recovery.py`. Keep these URLs separate from production settings.
3. Complete the approved daily Schedule → Queue → Daemon flow. Connect the worker to the private Blob store and configure an operator-approved retention duration, matching PostgreSQL client binaries, least-privilege database credentials, and durable backup job history. Verify a scheduled run, read-back and retention, administrator restore authorization and audit logs, and a restore into a separate empty Neon target. [Backup architecture](deployment.md#backup-limitation-and-vercel-only-architecture)
4. Obtain read-only Vercel access for both projects. Resolve each named production alias and compare its Git SHA with the GitHub check. Confirm roots `frontend/` and `backend/` or verify the intentional Services routing configuration if the team uses a combined project. Verify backend `main:app`, the frontend's HTTPS API URL, allowlisted CORS and environment assignments, effective function duration, and the database migration revision without exposing secret values.
5. After authorization for a preview deployment, apply candidate migrations to the isolated preview database, seed synthetic data, repeat all four browser workflows, and exercise an authenticated WSS reconnect across the deployed timeout with HTTP fallback. Review and authorize the production deploy after all gates pass.

The current production decision is **NOT READY FOR PRODUCTION**.

## Delivery preflight (28 December 2026)

- The live API reported delivery disabled. An authenticated read confirmed one active delivery zone.
- Six local delivery and feature-flag tests passed. The controlled provider responses exercised both Maps integrations, minimum fees, the delivery radius, provider failure, missing routes and administrator authorization for the address quote.
- The complete local backend run passed 94 tests. Seven tests requiring isolated PostgreSQL credentials or dedicated backup and restore databases were skipped in this run.
- The Vercel candidate built, but its readiness and admin sign-in checks returned `503`. A private read-only diagnostic confirmed that production Neon was reachable at Alembic revision `f21b6f22a041` and lacked the newer refresh-session, rate-limit and sandbox-payment tables. The production function received neither a Maps API key nor a restaurant address. Live routing and the existing production alias stayed in place.
- For activation, configure a Routes API key and the restaurant's address in the production API environment, then apply migrations through `dfb6c41ba780` using the direct Neon release connection and the documented backup and migration procedure. Stage and verify a mapped quote before promotion. [Production release procedure](deployment.md#current-production-topology-and-release-sequence)
