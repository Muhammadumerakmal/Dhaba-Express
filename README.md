# Dhaba Express V1

Dhaba Express is a restaurant ordering app with customer, kitchen and administrator workflows. See the [release acceptance report](docs/release-acceptance.md) for current results and the [release runbook](docs/release-runbook.md) for PostgreSQL setup, backup, and browser verification.

The in-app database backup and restore controls have been removed. Database recovery must be arranged and verified separately by the deployment operator. The hosted frontend and API require independent deployment and configuration; see [deployment notes](docs/deployment.md).

Sample photographs: [Punjabi Chicken Karahi](https://commons.wikimedia.org/wiki/File:Punjabi_Chicken_Karahi.JPG) by Miansari66, released to the public domain, and [Briyani food](https://commons.wikimedia.org/wiki/File:Briyani_food.jpg) by ArulkumarRajamani, [CC0](https://creativecommons.org/publicdomain/zero/1.0/). These are illustrative photos, not pictures of the restaurant's actual dishes. An uploaded catalog photo takes priority.

Additional sample photographs: [garlic naan](https://commons.wikimedia.org/wiki/File:Restaurant_Rajasthan_(Paris)_-_Garlic_Naan_(2).jpg) by Benoît Prieur (CC0), [masala chai](https://commons.wikimedia.org/wiki/File:Masala_Chai.JPG) and [Punjabi lassi](https://commons.wikimedia.org/wiki/File:Punjabi_Lassi.JPG) by Miansari66 (public domain), [samosa](https://commons.wikimedia.org/wiki/File:Samosa_img.jpg) by KISUMAR123 (CC0), and [seekh kabab](https://commons.wikimedia.org/wiki/File:Seekh_Kabab.JPG) by Miansari66 (CC0).

## Backend setup

Prerequisites are Python 3.11+, uv, and a Neon PostgreSQL database. Run the backend from `backend/` so the application and Alembic read the same `.env`. A local PostgreSQL server is unnecessary.

```bash
cd backend
cp .env.example .env
uv sync --locked
```

Set `DATABASE_URL` to the pooled URL from the Neon Console. In the release environment, set `DATABASE_MIGRATION_URL` to the direct URL for the same database. Keep the TLS query parameters included by Neon. The backend accepts both `postgresql://` and `postgresql+psycopg://`. Set `SECRET_KEY` to a deployment-specific secret from `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Set `CORS_ORIGINS` to the comma-separated frontend origins. [Neon setup](docs/release-runbook.md#neon-postgresql-setup)

```bash
uv run alembic upgrade head
uv run uvicorn dhaba.backend.main:app --app-dir src --loop dhaba.backend.core.event_loop:selector_loop --ws wsproto
```

The API is available at `http://localhost:8000`, Swagger at `/docs`, and database readiness at `/health`. The browser app uses the API under existing aliases. Versioned routes are published under `/api/v1`. Authentication is under `/auth` and tracking sockets are under `/ws`.

For a fresh development database, export four distinct passwords of at least 16 characters as `SEED_ADMIN_PASSWORD`, `SEED_KITCHEN1_PASSWORD`, `SEED_KITCHEN2_PASSWORD` and `SEED_CUSTOMER_PASSWORD`. Run `PYTHONPATH=src uv run python -m dhaba.backend.db.seed`. The demo users are `admin`, `kitchen1`, `kitchen2`, and `customer1`. Keep demo data and credentials in the development environment.

## Frontend setup

Use Node.js 20.9.0 or newer. Copy `.env.example` to `.env.local` in `frontend/` and point `NEXT_PUBLIC_API_URL` at the backend.

```bash
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

The frontend defaults to `http://localhost:3000`. In development, the API client uses `http://localhost:8000` when no URL is set; in production, missing `NEXT_PUBLIC_API_URL` produces a configuration error instead of calling localhost. Administrator and kitchen sign-ins open their respective dashboards.

## Validation

From `backend/`, run `uv run pytest -p no:cacheprovider -q` for local SQLite regression with the Neon test credential unset. For release validation, use `DHABA_TEST_DATABASE_URL` in the ignored `backend/.env.neon-test` file or in the test process environment. Use a direct connection to an empty database ending in `_test` on an isolated Neon endpoint. Run `uv run pytest -p no:cacheprovider --require-neon -q -rs` to exercise the suite on Neon. The migration tests run inside generated test schemas. Use two separate empty databases for the backup drill. [Validation runbook](docs/release-runbook.md#validation-commands)

Run `npm run lint` and `npm run build` from `frontend/`. For a Windows environment that blocks Next.js child process spawning, set `DHABA_BUILD_WORKER_THREADS=1` before the build. This selects Next.js worker threads and its TypeScript API checker. If the build cannot access the roaming telemetry directory, use `NEXT_TELEMETRY_DISABLED=1` and an `APPDATA` directory writable by the build.

## Browser tests

The browser suite runs with `npm run test:e2e` from `frontend/`. Point `DHABA_E2E_WEB_URL` and `DHABA_E2E_API_URL` at a dedicated, migrated loopback environment. Set `DHABA_E2E_BROWSER` to an installed Chromium executable or install the browser with Playwright. Supply the synthetic `SEED_ADMIN_PASSWORD` and `SEED_KITCHEN1_PASSWORD` through the test process environment.

## Deployment configuration

The existing production frontend and FastAPI deployments use separate Vercel projects rooted at `frontend/` and `backend/`, with Neon PostgreSQL behind the API. Set `NEXT_PUBLIC_API_URL` to the HTTPS API alias. Apply Alembic migrations using a direct Neon connection before promoting either service. Check `/health`, the frontend origin allowlist and the secure tracking transports on the staged API before promotion. [Deployment instructions](docs/deployment.md)

Delivery, weather, Cloudinary uploads and sandbox payments are configurable. Sandbox payments are for isolated exercises and are disabled on Vercel production. Signed uploads need all three `CLOUDINARY_*` settings. Set both refresh-cookie flags only when the browser storefront and API use same-site HTTPS domains with the exact storefront origin allowed. Explicit bearer auth is supported for separate sites and MCP clients. [Delivery activation](docs/deployment.md#enable-delivery)

The [task checklist](docs/tasks.md) records verified work, remaining V1 requirements and environment blockers.
