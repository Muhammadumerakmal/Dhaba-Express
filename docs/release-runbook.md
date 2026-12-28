# Dhaba Express V1 release runbook

## Neon PostgreSQL setup

1. In the Neon Console, select the intended organization and create or select the Dhaba Express project. Choose the deployment region and select the intended branch. Under **Postgres database → Databases → Add database**, create `dhaba_express` with the migration role as owner. Create or select that role under **Roles** first. Provision the runtime role with read/write access to the app database and schema using Neon's least-privilege procedure. Console-created roles normally inherit `neon_superuser`, so use a restricted runtime role. [Create a Neon project](https://neon.com/faqs/create-new-neon-project) · [Manage databases](https://neon.com/docs/manage/databases#create-a-database) · [Least-privilege roles](https://neon.com/docs/manage/roles#create-a-least-privilege-role)
2. Use **Connect** and select the intended branch, compute, database, and role. Copy a **pooled** URL for the runtime role. Turn **Connection pooling** off and copy a **direct** URL for the migration role. Set the pooled URL as `DATABASE_URL` in the backend secret store and the direct URL as `DATABASE_MIGRATION_URL` in the release environment. Keep the migration credential out of the runtime service when migrations run in a separate job. [Connect from an application](https://neon.com/docs/connect/connect-from-any-app) · [Neon connection pooling](https://neon.com/docs/connect/connection-pooling)
3. For development, copy `backend/.env.example` to the ignored `backend/.env`. Add the corresponding connection URLs and a freshly generated `SECRET_KEY`. Both the console's `postgresql://` URL and `postgresql+psycopg://` are supported. Keep the console's TLS query parameters and URL-encoded credentials intact. The application defaults Neon URLs to `sslmode=require&channel_binding=require` and rejects weaker SSL modes. Preserve `sslmode=verify-full` and the configured trust store if your deployment uses certificate verification. [Connect to Neon securely](https://neon.com/docs/connect/connect-securely)
4. From `backend/`, install the locked dependencies and apply migrations using the direct connection. Verify the revision and check backend readiness before routing traffic. Use a known-good backup before upgrading a database with existing data. The migration adding nonnegative stock checks deliberately fails on invalid legacy stock.

```powershell
Set-Location 'F:\day-21\dhaba-express-web\backend'
uv sync --locked
$env:PYTHONPATH = 'src'
uv run alembic upgrade head
uv run alembic current
uv run alembic heads
uv run uvicorn dhaba.backend.main:app --app-dir src --loop dhaba.backend.core.event_loop:selector_loop --ws wsproto
```

When using Neon pooling, the application releases client connections after each session and uses Neon's pool. A direct runtime URL instead uses a bounded SQLAlchemy pool with connection pre-ping. Alembic, test schemas, dumps and restores use direct connections. No local PostgreSQL server is needed.

### Provision the isolated Neon test database

Rotate the previously exposed Neon password before using any Neon URL again. Do not copy a password into chat, documentation, or `.env.example`. The old pooled connection to `neondb` is not a test target.

1. In the Neon Console, create or use a **separate test project** and select its test branch. Under **Postgres database → Roles**, create or select a role in this project. In **Databases → Add database**, create an empty database named `dhaba_test` with that role as owner. Keep the test role and compute endpoint separate from production. [Test database creation](https://neon.com/docs/manage/databases#create-a-database)
2. In that project's **Connect** dialog, select `dhaba_test` and its test role with **Connection pooling** off. Without posting or logging the URL, put it in the ignored `backend/.env.neon-test` file. A test-process environment variable with the same name takes precedence.

```dotenv
DHABA_TEST_DATABASE_URL=postgresql://TEST_ROLE:URL_ENCODED_PASSWORD@NEON_TEST_DIRECT_HOST:5432/dhaba_test?sslmode=require&channel_binding=require
```

3. Run the validation commands below. Leave the test URL out of the backend's application `.env` and production settings. The test runner rejects a pooled endpoint, a configured application endpoint, a non-test database name, routing and schema overrides, and a nonempty public schema. It verifies the actual database name and client TLS before creating a random test schema. It drops only the schema created for the test.

## Validation commands

From `backend/`, once the direct test URL is available and the virtual environment has the database and pytest dependencies:

```powershell
uv run --no-sync pytest -p no:cacheprovider --require-neon -q -rP -m postgresql tests/test_postgresql.py
uv run --no-sync pytest -p no:cacheprovider --require-neon -q -rs
uv run --no-sync pytest -p no:cacheprovider -q -rs tests/test_socket_transport.py
```

Use `uv sync --locked` first when setting up a new environment. The existing Windows environment can run the PostgreSQL suite directly with `.venv/Scripts/python.exe -m pytest` and the same arguments while the package registry remains blocked. `--require-neon` fails if the credential is missing or the target is not Neon. The PostgreSQL suite upgrades a clean throwaway schema, downgrades it to base, upgrades again and checks the catalog. Its output includes the server version. It also tests inventory contention, duplicate cancellation, concurrent kitchen claims, and identical and conflicting cash receipts. The full suite with the same connection adds rollback and workflow checks. Leave the test credential unconfigured for a local SQLite regression run. Record those results separately. The TCP WebSocket test runs real Uvicorn with the locked wsproto transport.

If dependency download is blocked in the workspace, run `uv sync --locked` on an approved network that can reach the package registry. If the approved dependency process supplies the exact locked wheel offline, verify its SHA-256 against the `wsproto` wheel entry in `backend/uv.lock` with `Get-FileHash -Algorithm SHA256`. Then install it into the existing backend environment with `uv pip install --python .venv/Scripts/python.exe --no-deps --offline 'C:\path\to\wsproto-1.3.2-py3-none-any.whl'` and run `.venv/Scripts/python.exe -m pytest -p no:cacheprovider -q -rs tests/test_socket_transport.py`. This offline command assumes the rest of the environment already matches the lockfile.

From `frontend/`, configure `.env.local` with the backend URL, and run `npm ci`, `npm test`, `npm run lint`, and `npm run build`. `npm test` validates session retry and tracking error handling with Node's built-in test runner. Browser journeys are separate. For the Windows sandbox used in the audit, the full build with type checking was run as follows:

```powershell
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:APPDATA = Join-Path (Get-Location) 'node_modules'
$env:DHABA_BUILD_WORKER_THREADS = '1'
npm.cmd run build
```

## Daily backup and isolated recovery

> **Vercel deployment blocker:** The local-directory `pg_dump` procedures below describe the existing host-based implementation; they are not valid as durable Vercel Function storage. Do not treat them as configured for Vercel. The recommended Vercel-only design is Schedule → durable Queue → Daemon worker → private Blob, using pinned PostgreSQL utilities. No part of that path is implemented or drilled. See [deployment configuration](deployment.md); keep release blocked until an isolated restore and retention drill pass.

Provision an owner-only backup directory on encrypted storage. Use a service account with read access to the source database and private write access to storage. Configure `BACKUP_DIRECTORY` as an absolute path and optionally `BACKUP_DATABASE_URL` for the backup account. Use an authenticated administrator to create a manual backup in the app, or schedule the CLI daily. PostgreSQL utilities must be on that account's PATH and compatible with the source server. The service uses a shared read-only snapshot for counts and `pg_dump`, validates archive readability with `pg_restore --list`, and writes a SHA-256 manifest alongside the archive. A scheduled failure exits with a nonzero code and logs an error without printing credentials. [PostgreSQL dump documentation](https://www.postgresql.org/docs/current/app-pgdump.html)

On Windows, create a daily task in **Task Scheduler → Create Task** with a dedicated service account, a daily trigger such as 02:00, and the following action. Configure the account environment before enabling the task and limit simultaneous runs to one.

- Program `<checkout>\backend\.venv\Scripts\python.exe`
- Arguments `-m dhaba.backend.db.backup`
- Start in `<checkout>\backend`
- Account environment `PYTHONPATH=<checkout>\backend\src` and the required database and backup settings. The private backend `.env` may supply application settings.

For a persistent host running one `schedule` process, today's archive is reused only after its SHA-256 digest and archive catalog pass verification. If no archive for the UTC day passes, the scheduler creates a fresh one and logs the failed verification.

Capture the task's exit status and logs through the host's scheduler or service log collection and alert on a nonzero exit, a missing daily archive or a failed recovery drill. The verifying account needs read access to the specific scheduled task and permission to inspect the backup inventory or its monitoring records. An operator who already has that access can supply the task trigger and last-run evidence without changing task permissions. Record the newest archive timestamp and configured retention policy, verify the expected archive generations, and confirm storage capacity. Retention and encryption access belong to the deployment operator. On systems with a terminal from the backend directory, the equivalent command is `$env:PYTHONPATH='src'; uv run python -m dhaba.backend.db.backup`.

Use a **fresh empty** database ending in `_restore_test`, on a recovery host or isolated environment. Configure `BACKUP_RESTORE_DATABASE_URL` only on that recovery instance. In **Admin → Restaurant management → Backups**, type the exact target database name next to a known archive and select **Restore to test database**. The app refuses the configured application/source database, a nonempty target, unknown IDs and a digest mismatch. Restore uses a single transaction without deleting existing objects, preserves audit history in the source app, and compares restored table record counts. Never give the restore account access to production. Maintain a separately tested provider recovery plan for real incidents. [PostgreSQL restore documentation](https://www.postgresql.org/docs/current/app-pgrestore.html)

For an automated drill, give the test suite the two freshly provisioned databases and an existing private output directory. The test creates synthetic records in the backup source and leaves the two dedicated test databases populated after validation.

The recovery operator can use the same safeguards from a terminal with the configured private backup directory and restore URL:

```powershell
$env:PYTHONPATH = 'src'
uv run python -m dhaba.backend.db.backup create
uv run python -m dhaba.backend.db.backup restore 'BACKUP_UUID' --confirm-database dhaba_restore_test
```

Replace `BACKUP_UUID` with the ID printed by the backup command. Run the restore subcommand only under the designated recovery account.

```powershell
$env:DHABA_BACKUP_TEST_SOURCE_URL = 'postgresql://TEST_ROLE:URL_ENCODED_PASSWORD@NEON_TEST_DIRECT_HOST:5432/dhaba_backup_test?sslmode=require&channel_binding=require'
$env:DHABA_BACKUP_TEST_RESTORE_URL = 'postgresql://TEST_ROLE:URL_ENCODED_PASSWORD@NEON_TEST_DIRECT_HOST:5432/dhaba_restore_test?sslmode=require&channel_binding=require'
$env:DHABA_BACKUP_TEST_DIRECTORY = 'F:\dhaba-backups-test'
uv run pytest -p no:cacheprovider -q tests/test_backup_recovery.py
```

With an operator-managed trusted archive, PostgreSQL tools can inspect it directly without connecting to the source. For direct recovery use the application's guarded restore. Avoid uploading arbitrary archive files for restore.

```powershell
$pgBin = Split-Path (Get-Command pg_restore.exe -ErrorAction Stop).Source
& "$pgBin\pg_restore.exe" --list 'F:\dhaba-backups\BACKUP_ID.dump'
Get-FileHash -Algorithm SHA256 'F:\dhaba-backups\BACKUP_ID.dump'
$env:PGSSLMODE = 'require'
$env:PGCHANNELBINDING = 'require'
& "$pgBin\psql.exe" -X -W -h NEON_TEST_DIRECT_HOST -p 5432 -U TEST_ROLE -d dhaba_restore_test
```

## Manual browser acceptance

Run this checklist from an interactive Windows desktop with ordinary browser permissions. Headless Edge and Chrome both failed during Mojo IPC and Crashpad startup in the audit workspace, even with isolated temporary profiles. Use an isolated Neon development database separate from the empty automated test database, provider configuration for test delivery addresses, and separate browser profiles for the customer, second customer, kitchen and admin.

In a backend PowerShell terminal, configure the development `.env`, run `uv sync --locked`, apply `uv run alembic upgrade head`, and set the four demo passwords as described in the [README](../README.md). Then start the API on loopback.

```powershell
$env:PYTHONPATH = 'src'
uv run python -m dhaba.backend.db.seed
uv run uvicorn dhaba.backend.main:app --app-dir src --loop dhaba.backend.core.event_loop:selector_loop --ws wsproto --host 127.0.0.1 --port 8000
```

In a frontend PowerShell terminal, point `NEXT_PUBLIC_API_URL` at `http://127.0.0.1:8000` in `.env.local` and include `http://localhost:3000` in the backend's `CORS_ORIGINS`. Run `npm ci`, `npm run build` and `npm run start`, then open `http://localhost:3000`. Repeat at approximately 375px and 1440px. Check visible focus, overflow, keyboard form submission, loading feedback with network throttling, empty lists for new accounts, and clear errors for failed requests.

1. Customer: register a new account and confirm invalid form handling. Sign in, browse categories, select a portion and optional extra, add the dish and change quantity in the cart. Review the server tax, extras, delivery/pickup and cash totals. Submit pickup and a valid delivery address, then try one outside the configured zone. Place an order, modify a waiting item's quantity/portion/extra, open tracking and verify status changes without reloading. Confirm history, profile and inbox. Submit a support ticket. Verify a second customer cannot access the first customer's tracking or inbox. Check that reviews appear only for completed orders and duplicate reviews are rejected.
2. Kitchen and cash desk: place an advance cash order followed by two pickup cash orders. Confirm the advance order is visible on hold and cannot start. Start the first eligible pickup order, verify the advance receipt in Cash desk with a delegated operator, and confirm the advance order becomes next in FIFO. Start it and check that the third order waits for a stove. Allow the cooking estimate to elapse and verify the reminder leaves the order Preparing. Mark cooked, then ready. Record a delivery or pickup as an administrator, reconcile previously received cash using its actual receipt time, and repeat the request to verify that the original receipt and audit record are preserved. Check that an ordinary kitchen account cannot record or reconcile cash.
3. Admin: create/edit a category and dish, add an extra, set availability and archive a dish. Create an ingredient and recipe, set stock below its minimum, verify the alert, and check order cancellation restoration. Create a kitchen account, grant/revoke cash access, deactivate it and verify denial. Configure a delivery zone and tax. Dispatch or complete a ready order, reply to a ticket and check the customer's reply. Moderate a review and verify public removal and audit entry. View a report for a known date, download PDF and Excel, and open both. Broadcast an in-app notification, mark it read as a customer, and verify browser refresh retains the state. Verify admin-only backup and publish no destructive test to production.
4. Live tracking: open a customer's order tracking page and use the browser's Network → WS view to confirm HTTP 101, incoming status updates during staff actions, and WSS in staging. Disconnect through the browser's network controls, change order status from the staff session, then reconnect. Compare the status shown with the tracking API. Record outcomes without WebSocket authorization headers or cookies. [OWASP WebSocket security guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)

Record usernames or anonymous IDs used, browser and viewport, database revision, timestamps and outcomes. Rotate any demo credentials. A route HTTP 200, a successful production build or a passing ASGI test cannot complete this browser checklist.


## Reduced-scope Vercel launch configuration

Use [deployment configuration](deployment.md) for the launch checklist. Set `DELIVERY_ENABLED=false` and `WEATHER_ESTIMATES_ENABLED=false`; pickup remains operational and no delivery fee is computed. Vercel Services config routes the `api` hostname to FastAPI and other hosts to Next.js in one project. Set public `NEXT_PUBLIC_API_URL` to the API Service HTTPS hostname before build. The Vercel API Function must support WSS; set `CORS_ORIGINS` to exact production frontend origins. Rotate the exposed Neon credential before production use.

The Vercel Services configuration uses `api.dhaba.example.com` as an example API host; replace it with the actual project domain before deployment. The backend service uses Python 3.12 and `main:app`. Use `vercel dev --local` to check the two services after the Vercel CLI is installed and linked. The reduced scope does not waive PostgreSQL concurrency, backup/restore, TCP WebSocket or interactive acceptance gates. Do not route real customer traffic until the [release acceptance report](release-acceptance.md) records those results.

### Vercel backup design correction — 2026-12-27

Do not implement scheduled backup as a long-running synchronous Function. Use a scheduled durable Queue job and a Vercel Daemon worker with explicitly pinned PostgreSQL utilities, private Vercel Blob storage and durable operation state. Admin actions enqueue jobs after server-side authorization. Make retries idempotent; persist status and audit records; only acknowledge after verification. Restore only to a separately identified empty `_restore_test` database. Delete old artifacts only after a newer archive has been read back and verified. Blob encryption at rest is not proof of client-side encrypted archives; the encryption requirement and key flow need explicit implementation evidence. The duration of the retention period also needs an approved value. Current local-filesystem backup handlers remain unsuitable for Vercel and no scheduled backup, Blob storage, queue, daemon, restore or retention operation has been executed there.

Platform references: [Vercel Queues](https://vercel.com/docs/queues), [Vercel Daemons](https://vercel.com/docs/daemons), [Vercel Schedules](https://vercel.com/docs/schedules), [Private Blob](https://vercel.com/docs/vercel-blob/private-storage), [Blob security](https://vercel.com/docs/vercel-blob/security).
