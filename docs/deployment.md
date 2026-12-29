# Vercel and Neon deployment plan

> 29 December 2026: the in-app backup/restore panel and HTTP routes have been removed. Earlier sections describing those controls are historical. Arrange and verify database recovery separately; existing operator CLI code is not a validated hosted recovery service.

## Current production topology and release sequence

The storefront at `dhaba-express.vercel.app` and FastAPI service at `dhaba-express-jc45-seven.vercel.app` use separate Vercel projects. The frontend builds against the public API URL. The frontend's Git configuration enables deployments from `main`. The backend's Git configuration pauses them while the direct Neon migration is pending. [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration)

1. Run `uv run alembic upgrade head` in a trusted release runner with an injected direct Neon migration credential. Confirm Alembic head `dfb6c41ba780`. The candidate readiness check expects the migrated schema. Existing releases can operate while the additive migrations are applied.
2. Build staged production deployments for the existing projects with `vercel deploy --prod --skip-domain`. Test the unique deployment URLs and inspect the logs. Exercise authenticated workflows and recovery on an isolated preview Neon database. Check production `/health` and read-only public endpoints before moving domain assignments.
3. Promote the verified API and then the storefront. Smoke-test both public aliases with the intended revision and verify `NEXT_PUBLIC_API_URL`, CORS and WSS. Restore normal `main` deployment settings after the migration window if deployment checks enforce compatibility. [Staged production deployments](https://vercel.com/docs/deployments/promoting-a-deployment)

The browser uses explicit bearer access tokens. Turn on `AUTH_REFRESH_COOKIE_ENABLED` and `NEXT_PUBLIC_REFRESH_COOKIE_ENABLED` together only for same-site storefront and API domains. Set `JWT_ISSUER` and `JWT_AUDIENCE` per environment. Vercel production uses PostgreSQL-backed rate-limit counters when SlowAPI is configured with its in-memory default. API consumers must sign in again after their pre-rotation refresh token expires or is rejected.

MCP uses Streamable HTTP at `/mcp` with a Dhaba access token in the `Authorization` header. The tools list available menu items, check a dish, return a customer's own order status or return an admin-only sales summary. If a browser client sends an `Origin` header, it must match the API origin allowlist. [MCP transport](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports)

The host-based backup CLI uses PostgreSQL utilities supplied by the operator and stores archives in an existing private, persistent directory. Run a single scheduler and configure alerting on failed jobs. The host-based backend supports an admin-authorized restore to a separately configured empty `_restore_test` database. The Vercel Function requires a worker and durable storage to expose those operations from the hosted admin panel.

## Optional combined Services topology

The repository-level configuration also describes a possible combined Vercel Services project with a dedicated API custom hostname. The existing separate production projects are the active topology. The combined project needs a dedicated, approved API hostname before use.

Vercel Services are currently Beta. Service build/runtime wiring is prepared in the repository-level [`vercel.json`](../vercel.json). Replace the example API host `api.dhaba.example.com` with the actual API custom domain before linking/deploying the Vercel project. Add that domain and the frontend domain to the same project. Requests to the API hostname route to the FastAPI Service; other hosts fall through to Next.js. No Vercel project or domain was created as part of this preparation.

## Compatibility findings

| Area | Finding | Deployment consequence |
|---|---|---|
| Python runtime | Vercel's Python runtime runs ASGI apps and supports Python 3.12. The project requires Python `>=3.11`; [`backend/.python-version`](../backend/.python-version) selects supported 3.12. | `backend/main.py` exports the existing FastAPI app after adding the existing `src/` package path. No app rewrite or dependency-version change is required. |
| Vercel Services | Services support separate roots/frameworks in one project and host-based rewrites. They are Beta. | Use `frontend/` and `backend/` service roots, API host rewrite first, then frontend fallback. Validate the generated deployment before production. |
| WebSockets | Vercel Functions support WebSockets with Fluid compute; FastAPI has a Vercel WebSocket setup. A connection closes when its Function reaches max duration. | The API Service uses 300 seconds for its Python functions. Client reconnect and persisted-status reload already exist. The `wsproto` lock remains unchanged. Run real deployed TCP/WSS acceptance before launch. |
| Database | Existing URL normalization requires TLS for Neon, adds `sslmode=require` and `channel_binding=require` where absent, and uses `NullPool` for Neon pooled endpoints. | Give runtime the Neon pooled URL. Each serverless invocation releases its client connection while Neon owns transaction pooling. Use a direct URL for Alembic only. Never use the production URL in tests. |
| Kitchen durability | Kitchen transitions are explicit staff HTTP actions. FIFO eligibility and state live in PostgreSQL; PostgreSQL transaction advisory lock serializes stove starts and the order row is locked. There is no resident kitchen worker or in-memory queue. | Function restarts do not erase kitchen state. Do not run a long-lived worker for kitchen fulfillment. Run the PostgreSQL race tests before trusting distributed concurrency. |
| Tracking | WebSockets reread the committed PostgreSQL status and the browser reloads the latest HTTP snapshot after reconnect. | State is shared across instances. A Function-duration close is expected; reconnect must recover. The current two-second database polling should be load-tested with expected simultaneous customer connections. |
| Backup | Existing code uses `pg_dump`/`pg_restore` subprocesses and `BACKUP_DIRECTORY` on local disk. Function filesystem is invocation-local/ephemeral, and the Python runtime does not guarantee those binaries. Functions also have finite duration (300 seconds on Hobby; Pro/Enterprise normally up to 800 seconds, with a 1,800-second beta for supported configurations). | The existing backup operation cannot be treated as a durable Vercel deployment unchanged. See the Vercel-only backup design below. Do not claim daily recovery is ready until it is implemented and drilled. |

Sources: [Vercel Python runtime](https://vercel.com/docs/functions/runtimes/python), [FastAPI on Vercel](https://vercel.com/docs/frameworks/backend/fastapi), [Vercel Services](https://vercel.com/docs/services), [Services routing](https://vercel.com/docs/services/routing), [Vercel WebSockets](https://vercel.com/docs/functions/websockets), [Function limits](https://vercel.com/docs/functions/limitations), [Neon pooling](https://neon.com/docs/connect/connection-pooling).

## Vercel Services configuration

`vercel.json` declares:

- `frontend` service rooted at `frontend/`; Vercel detects Next.js and its package lock.
- `api` service rooted at `backend/`, detected as FastAPI. Both the service configuration and the `[tool.vercel]` setting in `backend/pyproject.toml` point to `main:app`.
- API-host rewrite before catch-all frontend routing.
- 300-second Python Function duration. WebSocket clients reconnect after the limit.

The frontend build uses `npm ci` and `npm run build`. Keep the backend's `pyproject.toml` and `uv.lock` in sync. The `backend/main.py` entrypoint loads the application from `backend/src/`.

Run local compatibility checks from the repository root after installing/linking a Vercel CLI environment:

```powershell
vercel dev --local
```

Exercise both hostnames, `/health`, registration, sign-in, checkout and `/ws/orders/{id}`.

## Environment variables

Set values in Vercel Project Settings. Never commit credentials or expose backend secrets through `NEXT_PUBLIC_*`.

| Variable | Scope | Requirement |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Frontend build | `https://<api-custom-domain>`; public API hostname, no trailing slash. Since this is inlined at build time, set it for each environment before building. |
| `DATABASE_URL` | API runtime | Neon pooled PostgreSQL URL, TLS required, least-privilege application role. |
| `DATABASE_MIGRATION_URL` | Operator migration environment only | Neon direct URL for the matching database and migration role. Do not put a production migration role in a preview runtime. |
| `SECRET_KEY` | API runtime | Deployment-specific secret of at least 32 characters; different in production and preview. |
| `JWT_ISSUER` | API runtime | Explicit deployment issuer, kept stable for the environment. |
| `JWT_AUDIENCE` | API runtime | Explicit deployment audience, kept stable for the environment. |
| `CORS_ORIGINS` | API runtime | Exact frontend origin(s), comma-separated, no wildcard. Include approved preview origin only when preview uses its own isolated database and API. |
| `DELIVERY_ENABLED` | API runtime | `false` for pickup-only operation. See [enable delivery](#enable-delivery). |
| `WEATHER_ESTIMATES_ENABLED` | API runtime | `false` for reduced launch. |
| `STOVES` | API runtime | `2`. |
| `WS_ALLOW_QUERY_TOKEN` | API runtime | `false`; browser uses the existing WebSocket subprotocol token. |
| `DATABASE_POOL_SIZE`, `DATABASE_MAX_OVERFLOW` | API runtime | Used only for direct runtime connections; Neon pooled runtime uses `NullPool`. |
| `BACKUP_DIRECTORY` | Backup operation | Not durable on Vercel Functions; do not configure it as if it were persistent. Replace through the approved Vercel Blob design below. |
| `BACKUP_DATABASE_URL` | Backup operation | Optional direct least-privilege backup role URL, TLS required. |
| `BACKUP_RESTORE_DATABASE_URL` | Recovery operation only | Isolated empty database ending `_restore_test`; never grant this identity production write access. |
| `BLOB_READ_WRITE_TOKEN` | Production API project and future backup worker | Vercel provisioned this credential when connecting the private backup store to the production API project. The eventual worker needs its own authorized store connection. Keep preview storage and credentials separate. |
| `DHABA_BACKUP_ENCRYPTION_KEY` | Daemon backup worker, future | If application-level archive encryption is selected, provide a separately managed key through Vercel Secrets. Blob's at-rest encryption does not prove client-side encrypted archives. Not implemented. |
| `DHABA_BACKUP_RESTORE_DATABASE_URL` | Restore worker, future | Direct TLS Neon URL to a dedicated empty database whose name ends in `_restore_test`. Never point this at production. Not configured. |

## Enable delivery

Set `GOOGLE_MAPS_API_KEY` for the Google Routes API and `RESTAURANT_ADDRESS` in the production API project's environment. Verify that an active delivery zone has the intended radius and fees. Stage a candidate with `DELIVERY_ENABLED=true` after the database migration. Verify an in-zone quote and rejection of an out-of-zone address through the [admin address quote](api-design.md#post-apiv1admindelivery-zonesquote) before enabling the production flag and promoting the candidate. [Latest preflight results](release-acceptance.md#delivery-preflight-28-december-2026)

## Database migrations and environments

Vercel Services configuration has no safe reason to run production Alembic migrations as a service build step: builds also occur for previews, and build-time DDL would couple deploys to the wrong database. Before a production deployment, an operator should use the release environment with the direct `DATABASE_MIGRATION_URL` and run from `backend/`:

```powershell
uv sync --locked
uv run alembic upgrade head
```

Confirm migration head and `/health` before enabling production traffic. Provision isolated Neon databases per preview/test environment. The existing guarded PostgreSQL test command remains the source for migration round-trip and concurrency validation; do not point it at production `neondb`.

## Durable kitchen and background work

The application does not automatically start kitchen jobs on timers. Kitchen staff start and advance orders. A transaction-scoped PostgreSQL advisory lock enforces the two-stove/FIFO start policy across concurrent Functions; order, inventory, audit and notification state is database-backed. On function recycle, a request re-reads committed rows. This matches Vercel's request-oriented Service model; a resident daemon is unnecessary for kitchen transitions and must not be substituted for staff control.

The current WebSocket polls the database every two seconds per connected customer. Vercel routes each socket to one Function instance and closes it at the configured duration. Because status is persisted and the client reconnects/reloads, no process-local event bus is needed for correctness. Capacity/cost testing is still required; if polling load is too high, a Vercel-native Queues or managed Vercel Marketplace realtime design must be reviewed separately without changing customer authorization or event semantics.

## Backup limitation and Vercel-only architecture

On 28 December 2026, the private Blob store `dhaba-express-backups` was created in `iad1` and linked to the Production environment of `dhaba-express-jc45`. Vercel reported the store as active. The API project still has no dedicated backup or restore database connections. [Private Blob](https://vercel.com/docs/vercel-blob/private-storage)

The API project uses Vercel Hobby and its root is `backend/`. The Daemons beta requires a repository-root project. Hobby's 420 GiB-hours of provisioned memory cover 17.5 days per month for a single 1 GiB daemon. Activating the planned always-on worker requires a compatible project and plan or a persistent worker host. Vercel also offers scheduled containers on Hobby with a 300-second limit and no automatic retries. Using one for backups would require verified end-to-end runtime within that limit and a separate recovery workflow. [Vercel Daemons limits and project requirements](https://vercel.com/kb/guide/vercel-daemons) · [Vercel scheduled container limits](https://vercel.com/kb/guide/migrate-containers-from-aws-to-vercel)

The existing backup code's local directory is not durable across Vercel Function invocations, and `pg_dump`/`pg_restore` are not guaranteed in the Python runtime. Function maximum duration can also terminate a large backup or restore. Therefore the current daily backup and admin recovery feature is **not deployment-ready on Vercel unchanged**.

The safe Vercel-compatible design is an asynchronous, durable job path, not a synchronous Function that writes to local disk:

1. A Vercel Schedule emits a daily backup job. Admin-triggered backup and restore operations enqueue jobs only after existing server-side authorization. The scheduled path is service-authenticated and does not impersonate a human audit actor.
2. Vercel Queues holds durable jobs with at-least-once delivery and retries. Jobs must be idempotent, keep operation state in PostgreSQL, and acknowledge only after the artifact or restore result has been verified.
3. A Vercel Daemon worker image includes a pinned, compatible PostgreSQL client toolchain. Its scratch files are temporary job workspace only. Kitchen fulfillment remains PostgreSQL/staff-driven and does not move into this worker.
4. The worker uploads encrypted backup archives and integrity metadata to private Vercel Blob. Blob documents AES-256 encryption at rest; if the approved requirement means archive-level encryption before upload, a separately managed key and tested encrypt/decrypt flow are still required. Blob URLs and tokens must never reach the browser.
5. Restore is admin-authorized and worker-executed only against an independently identified, empty Neon database ending `_restore_test`. Verify target identity, archive integrity and restored catalog/counts before recording success. A production-target restore is rejected.
6. Retention removes an older artifact only after a newer backup is uploaded, read back and integrity-checked. The approved retention duration is not explicit in the inspected docs; make it an operator-configured policy after that requirement is clarified. Failures produce durable operation status and in-app/admin notification, with bounded retry and alerting.

This is a design recommendation, **not an implemented or validated feature**. The repository currently has local-filesystem `pg_dump`/`pg_restore` code and synchronous Admin routes. No Queue, Schedule, Daemon, Blob client, encryption workflow, durable job ledger, retention worker, or failure notification integration has been implemented. Do not configure a cron URL or declare backup readiness yet. Vercel Queues and Daemons are documented as Beta; verify their current account availability and limits before adoption. If Daemon support is unavailable, a Vercel-hosted container worker with durable queue and Blob remains a prerequisite; a Function-only approach is unsafe for long jobs and transient filesystem use.

Required compatibility spike and release evidence: pin/install the approved queue and Blob SDKs without changing unrelated lock versions; build the worker image with matching PostgreSQL client/server versions; prove its size and execution behavior; run an actual backup into private Blob; verify downloaded archive integrity/decryption; restore to a separate `_restore_test` Neon database; verify relationships and counts; test retries, failure alerts, authorization and retention. Provider point-in-time recovery is a useful additional safeguard but does not satisfy the application's admin backup/restore behavior.

Sources: [Vercel Queues](https://vercel.com/docs/queues), [Python Queues SDK](https://examples.vercel.com/docs/queues/python-sdk), [Vercel Daemons](https://vercel.com/docs/daemons), [Vercel Schedules](https://vercel.com/docs/schedules), [Private Blob](https://vercel.com/docs/vercel-blob/private-storage), [Blob security](https://vercel.com/docs/vercel-blob/security).

## Preview and production safety

Do not let a Vercel Preview frontend call the production API or Neon database. Give each preview deployment an isolated Neon database, distinct signing secret, exact CORS origin and API route/host pointing at the matching preview backend deployment. If the project cannot map preview API hostnames safely under its Services configuration, disable full-stack previews until a supported routing arrangement is verified.

## Current readiness

The Services skeleton and Python entrypoint are prepared, but deployment readiness is **BLOCKED** until: Vercel CLI/runtime validation succeeds; same-project host/domain routing and preview isolation are demonstrated; PostgreSQL integration/concurrency tests pass on isolated Neon; deployed TCP/WSS acceptance passes; durable backup/recovery/retention is implemented and drilled; and customer/staff browser acceptance passes. Current local regression on 27 December 2026: backend 78 passed, 6 skipped; frontend unit tests 5 passed; ESLint, TypeScript and production build passed. Four PostgreSQL cases, the backup restore drill and TCP WebSocket case were skipped for the documented environment blockers. No deployment has occurred.
