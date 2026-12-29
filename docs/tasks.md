# Dhaba Express V1 — Tasks.md

## 29 December 2026 scope change

- Remove in-app backup and restore controls and HTTP routes; retain operator tooling and historical audit entries.
- Use public-domain illustrative photos for the matching chicken karahi and biryani dishes, while preserving catalog uploads. Other dishes still require their own uploaded photos.
- Hosted availability, independent database recovery, isolated PostgreSQL races, and browser acceptance require deployment access and separate verification.
- Local validation: frontend lint, TypeScript and 5 unit tests passed. The production build compiled but failed when spawning TypeScript (`EPERM`). Backend pytest: 92 passed, 7 skipped, 2 failed because existing tests still expect the removed backup HTTP routes. The existing tests were retained. Hosted checks could not reach the documented frontend or API addresses from this environment.

## Completion brief checklist

### UI build sequence

1. Refine the storefront hierarchy, menu browsing, dish views and contact route.
2. Reuse dish configuration in the bag. Add quantity, account, confirmation and notification controls.
3. Apply shared elapsed and countdown displays to tracking, kitchen and staff. Verify alerts and staff actions independently.
4. Run the frontend and backend suites and browser acceptance at phone, tablet and desktop sizes. Record isolated database and hosted checks with their actual outcomes.

The milestone tables below retain historical evidence. Track current candidate validation separately.

- [ ] Storefront, menu and dish details, customization, cart, registration, profile, orders, cancellation, support, reviews and responsive accessibility.
- [ ] Argon2, JWT rotation/revocation, secure cookie and CSRF strategy, backend role/ownership validation, rate limiting, account lockout, error responses and audit logs.
- [ ] Catalog categories, dishes, archive, prices, availability, options and validated Cloudinary uploads.
- [ ] Order lifecycle, server totals, historical pricing, inventory transactions and idempotency.
- [ ] Cash receipts, reconciliation and configurable sandbox payment failure and retry.
- [ ] Delivery validation, zones, fees, weather estimates and shared HTTP client.
- [ ] Kitchen FIFO, two-stove concurrency, reminders, restart recovery and staff-confirmed fulfillment.
- [ ] SSE and WebSocket authentication, heartbeats, reconnect and cross-worker state.
- [ ] Admin and staff sections, sales analytics and exports, cash and staff activity, settings and audit history.
- [ ] PostgreSQL migration and rollback, scheduled backups, retention and isolated audited recovery.
- [ ] Authenticated read-only MCP tools.
- [ ] Production Dockerfiles and local Compose, separate Vercel services, Neon migrations and deployed smoke checks.
- [ ] Backend and frontend regression, build, browser journeys, PostgreSQL concurrency, backup restore and dependency review.

## Release execution on 27 December 2026

| Experience | Verified locally | Open release gate |
|---|---|---|
| Customer | Menu, customization, cart, registration, login, pickup checkout, lost-response retry, tracking, history, and eligible review passed in Chrome on PostgreSQL. | Vercel preview acceptance. |
| Admin | Live stats, order handoff, catalog, availability, inventory and recipes, staff, reviews, support, reports, settings, and backup status passed in Chrome. Backup API authorization, history, restore, and audit passed locally. | Durable hosted backups and preview acceptance. |
| Kitchen | FIFO, two stoves, cooked/ready, offline recovery, and persisted state passed in Chrome and local PostgreSQL concurrency tests. | Direct Neon and preview acceptance. |
| Staff | Separate login, assigned work, scoped details, cash permission checks, receipt, task completion, and history passed on local staging. | Vercel preview acceptance. |

The release candidate adds Alembic revision `f21b6f22a041` for checkout retry handling. The [release acceptance report](release-acceptance.md) records the release gates and exact remaining actions.

Follow the approved workflow: **Spec → Review → Design → Review → Tasks → Build → Validate**

Complete one task at a time. Test each milestone before moving forward. Do not change approved specifications without updating the documentation first.

---

## Milestone 1 — Project Setup

| ID | Description | Dependencies | Expected Outcome | Validation Criteria | Status |
|---|---|---|---|---|---|
| **T1.1** | Initialize GitHub repository with `dhaba-express` project | None | New Git repo with initial commit of spec.md, plan.md, docs/ | Repo exists on GitHub; local clone has all approved docs | VERIFIED — Local Git history and tracking refs record the repository and V1 publication. The earlier push is recorded in the origin/main reflog. |
| **T1.2** | Create Next.js project structure with TypeScript + Tailwind CSS | T1.1 | `npx create-next-app@latest dhaba-frontend --typescript --tailwind --app` produces Next.js app | `cd dhaba-frontend && npx next dev` starts successfully on http://localhost:3000 | VERIFIED — Next.js routes, TypeScript and Tailwind build. Final lint and production compilation pass. |
| **T1.3** | Create FastAPI backend project skeleton with SQLAlchemy + PostgreSQL | T1.1 | `pyproject.toml` with dependencies: `fastapi`, `sqlalchemy`, `psycopg2-binary`, `python-jwt`, `argon2-cffi` | `uv sync` completes without errors; `python -c "from dhaba.backend.app import app"` imports without error | PARTIAL — FastAPI started on migrated local PostgreSQL and locked wsproto 1.3.2 passed TCP validation. Direct Neon runtime settings still require confirmation. |
| **T1.4** | Configure environment variables (.env.example) | T1.2, T1.3 | `.env.example` with: `DATABASE_URL`, `SECRET_KEY`, `ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `WEATHER_URL`, `STOVES`, `PAYMENT_TIMEOUT` | `cp .env.example .env` works; variables are readable | VERIFIED — Frontend/backend environment templates present. Tests boot with explicit database and signing settings, and Git ignores local secret files. |
| **T1.5** | Configure Git and .gitignore | T1.1, T1.4 | `.gitignore` ignores `.venv/`, `__pycache__/`, `.env`, `*.db`, `*.log`, `report.json`; frontend `node_modules/` | `git status` shows only approved files; no secrets in tracked files | VERIFIED — Checked main tracking and preserved master. Git ignore checks exclude local environments, dependency caches and smoke files. |
| **T1.6** | Verify both applications start without errors | T1.2, T1.3, T1.4, T1.5 | Frontend: `next dev` runs; Backend: `uv run main.py` or `uv run pytest` works | Both apps start; no import errors; database connection string configured | PARTIAL — Both applications started on isolated local staging. Public Vercel frontend and API health responded. Live alias-to-SHA and private project settings require Vercel access. |

**Milestone 1 Release acceptance criteria:** All T1.x tasks pass; both frontend and backend applications start without errors.

---

## Milestone 2 — Database Foundation

| ID | Description | Dependencies | Expected Outcome | Validation Criteria | Status |
|---|---|---|---|---|---|
| **T2.1** | Create SQLAlchemy model definitions for all 12 tables | None (but reference docs/database.md) | Python models: `users`, `categories`, `foods`, `customizations`, `ingredients`, `recipes`, `orders`, `order_items`, `payments`, `delivery_zones`, `support_tickets`, `audit_logs` | All models import without error; `__tablename__` matches database schema; relationships defined via `back_populates` | VERIFIED — Original 12 ORM domain models register with relationships. SQLite creates the metadata and API regressions exercise relationships. Offline PostgreSQL column names match 15 total models including the additional settings, inbox and review tables. |
| **T2.2** | Create Alembic migration setup for PostgreSQL schema | T2.1 | `alembic init migrations`; `env.py` configured with `target_metadata = Base.metadata`; first migration `e0e5c0e1_create_tables.py` generated | `alembic upgrade head` creates all tables in PostgreSQL; `inspector.has_table()` returns True for all 12 tables | VERIFIED — On 2026-12-26, Alembic upgraded the user-provided live Neon database from an empty public schema through `7e25d2714bf0`. A read-only check confirmed that revision and all 16 public tables (15 domain tables plus `alembic_version`). No downgrade or test suite was run against this live database. |
| **T2.3** | Implement database session management (get_db dependency) | T2.1, T2.2 | `async def get_db() -> AsyncGenerator[AsyncSession, None]: yield session` with proper cleanup | FastAPI endpoint with `Depends(get_db)` works; session closed after each request; no connection leaks | VERIFIED — Request-scoped session dependency commits or rolls back and closes; SQLite API regressions observe data in separate requests. |
| **T2.4** | Implement database transaction strategy (commit on success, rollback on error) | T2.3 | All API endpoints use `try/except/finally` with `db.commit()` on success, `db.rollback()` on error | Invalid operations trigger rollback; valid operations persist data; `db.close()` always executes | PARTIAL — Transaction rollback passed on local PostgreSQL, including insufficient stock and concurrent orders. Direct TLS Neon validation is pending. |
| **T2.5** | Create database initialization seed data (users, categories, sample menu) | T2.2, T2.4 | `init_db()` function inserts: 3 categories, 7 sample foods with prices/cook times, 1 admin user (hashed pw), 2 kitchen staff | `SELECT COUNT()` queries return expected rows; seed data is idempotent (can re-run) | PARTIAL — Seeding and the seven-dish order passed in the PostgreSQL suite with synthetic data. Direct TLS Neon validation is pending. |
| **T2.6** | Verify database schema matches docs/database.md | T2.2, T2.5 | All columns, types, constraints, indexes from database.md present in PostgreSQL | `inspector.get_columns('users')` matches definition; unique constraints enforced; CHECK constraints work; indexes used by queries | PARTIAL — Local PostgreSQL 17.12 catalog comparison and isolated Alembic upgrade, downgrade and re-upgrade passed through f21b6f22a041. Current production revision and direct Neon migration validation require access. |

**Milestone 2 Release acceptance criteria:** All T2.x tasks pass; database schema fully matches design; session management and transactions work correctly; seed data populates all tables.

---

## Milestone 3 — Authentication and Authorization

| ID | Description | Dependencies | Expected Outcome | Validation Criteria | Status |
|---|---|---|---|---|---|
| **T3.1** | Implement Argon2 password hashing utility | None (preserve learning objective from dhaba-starter) | `hash_password(plain_password)` → Argon2 hash; `verify_password(plain, hash)` → bool | Hashes are unique per call (Argon2 random salt); verification returns True for correct password, False for wrong password | VERIFIED — Argon2 hashing and verification run through registration/login and staff-account API regressions. |
| **T3.2** | Implement user registration endpoint `POST /auth/register` | T2.4, T3.1 | Validates `username` uniqueness, `email` uniqueness, `password >= 8 chars`; creates user with Argon2 hash; returns user JWT tokens | `400` if username taken; `422` if password < 8; `201` with user data + tokens on success | VERIFIED — SQLite register regression confirms success, duplicate handling and short-password rejection. |
| **T3.3** | Implement login endpoint `POST /auth/login` | T2.4, T3.1 | Authenticates username/password against Argon2 hash; issues access token (15 min) + refresh token (7 days); never reveals which part is wrong | `401` on wrong credentials (generic "Wrong username or password"); `200` with tokens on success | VERIFIED — SQLite login regressions cover valid, wrong-password and unknown-user flows. Disabled-account behavior is covered by the release API tests. |
| **T3.4** | Implement JWT authentication middleware (Depends) | T3.2, T2.3 | `current_user` dependency that: decodes JWT, validates token not expired, retrieves user from DB, checks `is_active` | Protected endpoints without valid token return `401`; expired token returns `401`; inactive user returns `403` | VERIFIED — Purpose, issuer, audience, expiry and database account status enforced. SQLite regression denies expired and refresh tokens on a protected route. |
| **T3.5** | Implement role-based access control middleware | T3.4 | `role_required('admin')`, `role_required('customer')`, `role_required('kitchen_staff')` decorators/dependencies | Non-admin accessing admin endpoint returns `403`; non-customer accessing customer endpoint returns `403`; correct role returns `200` | VERIFIED — API role and ownership regressions cover customer/admin/kitchen operations, delegated staff cash and protected backups. |
| **T3.6** | Implement `POST /auth/refresh-token` endpoint | T3.3 | Accepts valid refresh token; issues new access token; revokes used refresh token (or rotates) | `401` on invalid/expired refresh token; `200` with new access token on success | VERIFIED — SQLite JSON refresh yields a usable access token and rejects an inactive account. The frontend retries an expired access request through the same refresh API. |
| **T3.7** | Test authentication flow end-to-end | T3.2, T3.3, T3.4, T3.5 | Register → Login → Access protected resources → Refresh token → Logout | Full flow works; tokens validated; role checks enforced; password hashing correct | PARTIAL — Chrome registration and four-role sign-in, API access boundaries and automated session refresh passed. Hosted preview acceptance remains pending. |

**Milestone 3 Release acceptance criteria:** All T3.x tasks pass; authentication flow works end-to-end; RBAC enforced; Argon2 hashing correct; token lifecycle managed.

---

## Milestone 4 — Menu and Customer Ordering

| ID | Description | Dependencies | Expected Outcome | Validation Criteria | Status |
|---|---|---|---|---|---|
| **T4.1** | Implement food retrieval endpoints | T3.4 | `GET /api/v1/menu/categories`, `GET /api/v1/menu/foods`, `GET /api/v1/menu/foods/{id}` | Returns paginated lists; filtering by category/availability works; search by name works; `404` on missing food | VERIFIED — SQLite verifies catalog search, category detail, unavailable items, archived foods and filtering inactive customizations. |
| **T4.2** | Implement customer order placement `POST /api/v1/orders` | T3.4, T2.4, T2.5, T5.1, T5.2 | Validates: dish exists, quantity 1-20, portion size available, customizations valid; calculates total (price × quantity + customization deltas + tax + delivery); validates and reserves ingredients, then automatically confirms and queues the order | `400` if insufficient ingredients; `400` if invalid customization; `201` with order ID, status `waiting` and total; ingredients decremented transactionally | PARTIAL — Chrome passed customized pickup checkout and retried a lost response without creating a second order. Local PostgreSQL passed concurrent stock reservation. Direct Neon and hosted preview remain pending. |
| **T4.3** | Implement order modification `POST /api/v1/orders/{id}/modify` | T3.4, T4.2 | Only allowed before preparation starts (status != `preparing`, `cooked`, `ready`, `out_for_delivery`, `delivered`, `picked_up`); updates items, recalculates total | `400` if order already in prep or later; `404` if order not found or not user's; `200` with updated order on success | VERIFIED — SQLite covers quantity, extras and portion changes, stored tax, unchanged line preservation and denial after prep. Previously stored multi-line orders without per-line snapshots require staff reconciliation. |
| **T4.4** | Implement order cancellation `POST /api/v1/orders/{id}/cancel` | T3.4, T4.2 | Before preparation, restore reserved ingredients. After preparation begins, cancel without restoring ingredients. The API does not issue cash refunds; physical reimbursement follows the restaurant's separate procedure in `spec.md`. | `400` if order in final statuses (`delivered`, `picked_up`); `200` with status `cancelled` and `ingredients_restored` flag | PARTIAL — Local PostgreSQL passed concurrent cancellation and exactly-once restoration before preparation. The API checks enforce the before/after distinction. Direct Neon validation remains pending. |
| **T4.5** | Implement order tracking `GET /api/v1/orders/{id}/track` | T2.4, T4.2 | Returns current status, last updated timestamp, estimated delivery minutes | `200` with `current_status`, `last_updated`, `estimated_delivery_minutes`; WebSocket connection possible from this endpoint | VERIFIED — SQLite tracking API enforces ownership and returns the stored state. Mocked delivery and weather responses verify delivery ETA. |
| **T4.6** | Implement customer order history `GET /api/v1/orders` | T3.4 | Paginated list of current user's orders with optional status filter | `200` with paginated orders; `skip`/`limit` work; `status` filter narrows results; empty list if no orders | VERIFIED — SQLite order history and object-access regressions. The customer history page builds and serves; browser acceptance is tracked separately. |
| **T4.7** | Test menu and ordering flow end-to-end | T4.1, T4.2, T4.3, T4.4, T4.5, T4.6 | Customer browses menu → places order → modifies if needed → cancels if needed → tracks order → views history | All business rules enforced; invalid orders rejected; modifications blocked at correct status; cancellations follow restoration rules; tracking updates correctly | PARTIAL — Chrome passed menu, customized pickup checkout, tracking, history and review. PostgreSQL API checks covered changes and cancellation. Hosted preview and direct Neon remain pending. |

**Milestone 4 Release acceptance criteria:** All T4.x tasks pass; customers can browse menu, place valid orders, modify/cancel before prep starts, track orders, and view order history. Invalid orders rejected per business rules.

---

## Milestone 5 — Inventory and Recipes

| ID | Description | Dependencies | Expected Outcome | Validation Criteria | Status |
|---|---|---|---|---|---|
| **T5.1** | Implement recipe model and CRUD endpoints | T2.1, T2.4 | `GET /api/v1/admin/recipes`, `PUT /api/v1/admin/recipes/{food_id}` | Admin can create/read/update recipe ingredient requirements; each food has recipe rows for required ingredients; `UNIQUE(food_id, ingredient_id)` constraint | VERIFIED — Recipe list and replacement cover creation, editing and removal of omitted ingredient rows through versioned routes. SQLite regression verifies updates. |
| **T5.2** | Implement ingredient model and CRUD endpoints | T2.1, T2.4 | `GET /api/v1/admin/ingredients`, `PUT /api/v1/admin/ingredients/{id}` | Admin can view all ingredients with `current_stock`, `minimum_stock`; update stock levels; low-stock flag logic | VERIFIED — SQLite API tests cover ingredient creation, name and unit edits, stock and threshold updates, and deactivation. Unit changes are rejected when stock, thresholds or recipes depend on the current unit. |
| **T5.3** | Implement ingredient stock deduction on order confirmation | T4.2, T5.1, T5.2 | When order moves from `placed` → `confirmed`: transactionally deduct ingredients based on recipes × quantity × portion size × customizations; if any ingredient insufficient → rollback order confirmation, return error | `400` "Insufficient stock for one or more ingredients" if not enough stock; ingredients decremented correctly on success; no partial deductions | PARTIAL — PostgreSQL tests passed insufficient-stock rollback and concurrent deductions. Direct TLS Neon validation remains pending. |
| **T5.4** | Implement low-stock alert logic | T5.2, T5.3 | When `current_stock <= minimum_stock` → flag `is_low_stock = true`; admin notified via API or logs | Query `SELECT * FROM ingredients WHERE current_stock <= minimum_stock` returns alerts; `is_low_stock` computed column or view works | VERIFIED — SQLite verifies the threshold list, one durable administrator notification on crossing, and no duplicate notification below the threshold. |
| **T5.5** | Implement stock restoration for eligible cancellations | T4.4, T5.3 | If order cancelled before preparation starts → restore all deducted ingredients to `current_stock`; if cancelled after preparation begins → no automatic restoration | `UPDATE ingredients SET current_stock = current_stock + restored_quantity` executed; `ingredients_restored = True` in cancel response if before prep; `False` if after prep | PARTIAL — PostgreSQL passed concurrent cancellation restoration and the persisted early/late outcome. Direct TLS Neon validation remains pending. |
| **T5.6** | Implement portion size × customization adjustment calculations | T5.1, T5.3 | `base_quantity` + (`adjust_per_portion` × portion_size_increment) + (`adjust_per_customization` × number_of_customizations) → final required quantity | Calculation logic tested with various portion sizes and customization counts; correct quantities deducted for each combination | VERIFIED — SQLite verifies quantities × portions × extras, quote amounts and line changes with historical tax. |
| **T5.7** | Test inventory and recipe flow end-to-end | T5.1, T5.2, T5.3, T5.4, T5.5 | Admin sets up ingredients/recipes → customer orders → ingredients deducted → low-stock alerts trigger → cancellation restores stock (if eligible) → insufficient stock blocks order | All inventory rules enforced; deductions transactional; restoration follows agreed rules; low-stock alerts functional | PARTIAL — Chrome saved an ingredient and a recipe. Local PostgreSQL API checks covered stock and concurrency. Hosted preview and direct TLS Neon remain pending. |

**Milestone 5 Release acceptance criteria:** All T5.x tasks pass; ingredient recipes configured; stock deducted transactionally on order confirmation; low-stock alerts functional; cancellation restoration follows agreed rules (before/after preparation).

---

## Milestone 6 — Payments and Kitchen Processing

| ID | Description | Dependencies | Expected Outcome | Validation Criteria | Status |
|---|---|---|---|---|---|
| **T6.1** | Implement cash payment methods (advance_deposit, cod, pickup) | T3.4, T4.2 | Payment record created with `order_id`, `method`, `status: pending`; amount from order total; linked to order (one payment per order) | `201` on payment creation; `400` if payment already exists for order; payment status `pending` initially | VERIFIED — Checkout exercises the advance deposit, pickup and delivery cash methods and maintains separate payment and order states. |
| **T6.2** | Implement payment verification workflow (admin/authorized staff) | T3.5, T6.1 | Orders confirm at checkout. Authorized cash operators verify, record, or reconcile cash independently of order status. Verified or Paid advance cash allows preparation. | `POST /api/v1/payments/verify/{payment_id}` records cash. `POST /api/v1/payments/reconcile` records a prior receipt. Preserve the original receipt on retries. | VERIFIED — SQLite checks customer denial, delegated staff, revocation, Verified/Paid status, receipt reconciliation, replay and audit details. PostgreSQL receipt races are tracked under T6.4. |
| **T6.3** | Implement FIFO kitchen queue with max 2 simultaneous preparing | T3.4, T4.2, T6.2, T7.1-7.4 | Start the oldest eligible confirmed order under a shared transaction lock. Hold unpaid advance cash orders and keep both stove slots available to eligible orders. | `POST /kitchen/orders/{id}/start` returns `409` when advance cash is unverified, an older eligible order is waiting, or the kitchen is full. Verify concurrent claims on PostgreSQL. | PARTIAL — Chrome and local PostgreSQL passed FIFO and the two-stove limit, including concurrent claims on PostgreSQL. Direct TLS Neon validation remains pending. |
| **T6.4** | Implement the approved staff-controlled fulfillment and cash workflow | T6.2, T6.3 | Authorized staff record cooking start, cooked, ready, dispatch, and pickup or delivery. Cash operators record or reconcile receipt. Timers provide estimates and reminders. Persist audit history and customer events. | Verify the advance-cash gate, physical transitions, order-scoped notifications, audit actors and duplicate prevention, including concurrent receipt recording on PostgreSQL. | PARTIAL — Chrome completed approved kitchen/staff pickup work and cash receipt, with final handoff recorded by an administrator. Local PostgreSQL payment races passed. Direct Neon and hosted preview validation remain pending. |
| **T6.5** | Implement kitchen status endpoint `GET /api/v1/kitchen/status` | T6.3 | Returns `orders_preparing`, `orders_waiting`, `max_simultaneous_preparing` | `200` with correct counts; reflects real-time kitchen state; FIFO ordering visible | VERIFIED — SQLite checks waiting/active counts, available slots and capacity in the kitchen API. |
| **T6.6** | Test payments and kitchen flow end-to-end | T6.1, T6.2, T6.3, T6.4 | Advance cash confirms then waits for verification. COD and pickup enter the eligible queue while pending. Staff confirm physical steps and record cash. | Verify separate cash and order states, FIFO and capacity, legal transitions, actor audits and customer notification delivery. | PARTIAL — Local PostgreSQL passed the cash and kitchen rules, parallel claims and receipt races. Chrome verified the kitchen and staff pickup workflows. Direct Neon and hosted preview remain pending. |

**Milestone 6 release acceptance criteria.** Verify authorized cash collection and reconciliation, the advance-payment start gate, FIFO among eligible orders, the two-stove limit, physical staff transitions, customer updates, and the corresponding audit history.

---

## Milestone 7 — Delivery and Live Tracking

| ID | Description | Dependencies | Expected Outcome | Validation Criteria | Status |
|---|---|---|---|---|---|
| **T7.1** | Implement delivery zone configuration endpoints | T3.5, T2.4 | `GET /api/v1/admin/delivery-zones`, `POST /api/v1/admin/delivery-zones`, `PUT /api/v1/admin/delivery-zones/{id}` | Admin can create/update delivery zones with `max_distance_km`, `rate_per_km`, `min_fee_cents`; validation: distance > 0, rate > 0, min fee >= 0 | VERIFIED — SQLite administrator zone creation/change and customer authorization tests pass, and the admin zone form builds. |
| **T7.2** | Implement delivery fee calculation (per-km + minimum fee) | T7.1, T4.2 | Existing zone fee calculation; pickup fee is zero | Existing SQLite and mocked-route tests passed. | DEFERRED ? Implementation is retained, but delivery and all fee calculation are disabled for the reduced-scope launch. Re-enable only after provider and PostgreSQL acceptance. |
| **T7.3** | Implement maximum delivery distance check | T7.1, T4.2 | Reject delivery beyond configured maximum and offer pickup | Mocked Maps checkout verifies over-limit rejection. | DEFERRED ? Map-based delivery and distance enforcement are outside launch scope; backend delivery flag rejects requests before route lookup. |
| **T7.4** | Implement weather-based delivery estimate | T3.4, T6.3, T6.4 | Dedicated provider: rain 50 minutes, dry 30 minutes, provider failure fallback 30 minutes with warning | Mocked responses verify rain, dry and 30-minute provider-failure fallback. | DEFERRED ? Weather estimates are disabled and make no request during this launch. The fallback applies only when weather is enabled and its provider fails. |
| **T7.5** | Implement WebSocket `WS /ws/orders/{order_id}` for live updates | T3.4, T4.6 | Connection with JWT token; server broadcasts status changes; client receives updates without manual refresh; reconnecting customers receive latest persisted status from DB | WebSocket connection established with valid token; status changes pushed to client; disconnect/reconnect receives latest status from DB; no manual page refresh needed | PARTIAL — Locked wsproto 1.3.2 passed authenticated TCP checks for ownership, roles, origin, live updates and persisted recovery. Authenticated hosted WSS and Function timeout validation remain pending. |
| **T7.6** | Build customer tracking page (Next.js component) | T1.2, T4.5, T7.5 | Page shows live order status, a preparation estimate and the delivery ETA; updates automatically | Next.js page at `/tracking/[orderId]` loads; WebSocket connects; status updates appear live, the client recovers from temporary failures, and the ETA is displayed | PARTIAL — Chrome verified pickup tracking and observed the ready-to-picked-up transition through the fallback with WSS disabled. Hosted WSS remains pending. Delivery and weather are deferred. |
| **T7.7** | Test delivery and tracking flow end-to-end | T7.1-T7.6 | Customer places delivery order → delivery fee calculated → weather estimate applied → WebSocket updates status → tracking page shows live updates | Delivery fee correct per zone; weather estimate applied; live tracking updates without refresh; distance check enforced; fallback behaviors work | PARTIAL — Local TCP and Chrome pickup tracking passed. Delivery provider validation remains deferred for the pickup-only launch. Hosted WSS remains pending. |

**Milestone 7 Release acceptance criteria:** All T7.x tasks pass; delivery zones configured; fees calculated correctly; max distance enforced; weather estimates with fallbacks; WebSocket live tracking works; customer tracking page functional.

---

## Milestone 8 — Admin Dashboard and Supporting Features

| ID | Description | Dependencies | Expected Outcome | Validation Criteria | Status |
|---|---|---|---|---|---|
| **T8.1** | Implement admin dashboard stats endpoint `GET /api/v1/admin/dashboard/stats` | T2.4, T4.2, T6.2, T6.3 | Returns `total_orders`, `orders_by_status` (all 10 statuses), `total_revenue_cents` (delivered+picked-up only), `average_order_value_cents`, `low_stock_ingredients_count` | `200` with correct counts; revenue only from delivered+picked-up; low-stock count from ingredients query | VERIFIED — SQLite verifies the dashboard and completed-order revenue. The administrator dashboard serves on HTTP. |
| **T8.2** | Implement support ticket CRUD endpoints | T3.4, T2.4 | `POST /api/v1/support/tickets` (customer submits), `GET /api/v1/support/tickets` (user's tickets), `GET /api/v1/support/tickets/{id}` (with admin reply), admin reply updates | Customer can submit tickets; user sees their tickets; admin can reply; `admin_reply` field populated; `resolved_at` set when status → `resolved` | VERIFIED — SQLite customer ticket creation, authorization, admin reply and status pass. Customer and admin pages build; browser coverage stays separate. |
| **T8.3** | Implement tax configuration endpoints | T3.5, T2.4 | `GET /api/v1/admin/taxes`, `PUT /api/v1/admin/taxes` → updates `tax_percentage`; tax calculated at checkout; historical orders retain original tax | `200` with current `tax_percentage`; update works; new orders use new percentage; historical orders unchanged; tax appears separately in order summary | VERIFIED — SQLite verifies persisted administrator tax, separate checkout tax and historical tax behavior on edits. |
| **T8.4** | Implement report generation endpoints | T2.4, T4.2, T6.2 | `GET /api/v1/admin/reports?date_from=...&date_to=...&format=json|pdf|excel`; revenue from delivered/picked-up orders only; best-selling items; ingredient consumption; inventory status; payment reports | `200` with JSON, PDF, or Excel output as requested; PDF and Excel are included in the approved `spec.md` report scope. | VERIFIED — SQLite tests JSON reporting, completed-order revenue, PDF xref, and actual XLSX ZIP/XML exports. Browser viewing of downloaded files remains part of acceptance. |
| **T8.5** | Implement staff management endpoints | T3.5, T2.4 | `GET /api/v1/admin/staff`, `POST /api/v1/admin/staff` (admin creates staff account), `DELETE /api/v1/admin/staff/{id}` (soft deactivate) | Only admin can create staff; staff accounts have `role: kitchen_staff`; deactivation sets `is_active: False`; created staff can login with their credentials | VERIFIED — SQLite exercises staff creation, protected access, deactivation and cash permission changes. Staff management UI builds. |
| **T8.6** | Implement notification sending (in-app only, V1 scope) | T3.5, T2.4 | `POST /api/v1/admin/notifications/send` → queues event-driven notification; in-app notifications visible in customer dashboard; email/WhatsApp/SMS out of V1 scope | `202` accepted; in-app notification stored; `400` if WhatsApp/SMS requested (out of scope); event-driven (does not block order processing) | VERIFIED — SQLite exercises durable inbox events, read and unread state, recipient access, role gates, and rejection of unapproved delivery channels. |
| **T8.7** | Google Maps Platform distance calculation integration | T7.1, T7.2 | Map-based distance calculation for delivery zones; `distance_km` between restaurant (Karachi coords) and customer address; used for fee calculation | Validate the mapped distance against the active delivery radius, then calculate the fee. Offer pickup if the route cannot be validated. | PARTIAL — Controlled tests verify distance, radius and fees. Production reports delivery disabled. Live Maps validation belongs to the deferred delivery scope. |
| **T8.8** | Test admin workflows end-to-end | T8.1-T8.7 | Admin logs in → views dashboard stats → manages ingredients/recipes/taxes/staff → generates reports → sends in-app notifications; support tickets managed | All admin endpoints functional; RBAC enforced (non-admin gets 403); reports contain correct data; notifications work; staff management correct | PARTIAL — Chrome verified live stats, catalog, availability, inventory, recipes, staff, support, reviews, reports, settings and backup status. A configured local API backup/restore drill passed. Hosted staging and durable recovery remain pending. |

**Milestone 8 Release acceptance criteria:** All T8.x tasks pass; admin dashboard functional; stats calculated correctly; support tickets managed; tax config works; reports generated; staff managed; in-app notifications only (WhatsApp/SMS out of V1 scope).

---

## Milestone 9 — Testing, Security and Deployment

| ID | Description | Dependencies | Expected Outcome | Validation Criteria | Status |
|---|---|---|---|---|---|
| **T9.1** | Implement pytest test suite structure | None | `tests/` directory with conftest.py, test database fixture; tests use `asyncpg` or `psycopg2` for PostgreSQL; test client for FastAPI | `uv run pytest` runs without errors; database fixture creates clean test DB per test; test client works for endpoint testing | VERIFIED — A repeatable SQLite default suite with per-test fixtures and opt-in isolated migrated PostgreSQL schemas is configured. |
| **T9.2** | Write authentication tests (registration, login, RBAC, token refresh) | T3.1-T3.7 | Test register with valid/invalid data; login with correct/wrong password; RBAC 403 on wrong role; token refresh works; token expiry returns 401 | All auth endpoints tested; 100% coverage of T3.x business rules; password hashing verified; error responses correct | VERIFIED — SQLite tests validate registration, login, Argon2 use, JWT expiry and purpose, refresh, account deactivation and role isolation. |
| **T9.3** | Write inventory and recipe tests | T5.1-T5.7 | Test recipe creation; ingredient stock deduction; low-stock alerts; cancellation restoration (before/after prep); insufficient stock blocks order; portion/cust adjustment calculations | All inventory business rules tested; deductions transactional; restoration rules enforced; calculations correct; edge cases handled | PARTIAL — Local PostgreSQL tests passed stock deductions, checked rollback and competing reservations. Direct Neon verification remains pending. |
| **T9.4** | Write order and payment tests | T4.1-T4.6, T6.1-T6.3 | Test order placement with valid/invalid items; modification/cancellation rules; payment creation/verification; advance deposit flow; COD flow; order status transitions | All order business rules tested; payment workflows correct; status transitions valid; modification/cancellation at correct stages; payment separates from order status | PARTIAL — Local PostgreSQL passed concurrent order, receipt and cancellation cases. Chrome verified retry idempotency and pickup through review. Direct Neon and hosted staging remain pending. |
| **T9.5** | Write kitchen and delivery tests | T6.3-T6.4, T7.1-T7.6 | Test FIFO kitchen queue with max 2 preparing; one order failure isolates; delivery fee calculation; max distance check; weather estimate with fallback; WebSocket status updates | FIFO ordering enforced; max 2 preparing limit; failure isolation; fee calc correct; distance check; weather fallback; WS updates live | PARTIAL — Local PostgreSQL FIFO and capacity races and TCP tracking passed. Chrome verified recovery. Hosted WSS remains pending. Live delivery and weather providers remain deferred. |
| **T9.6** | Write admin and security tests | T8.1-T8.7, T9.2 | Test admin-only endpoints return 403 for non-admins; revenue calc only delivered+picked-up; report formats; tax historical preservation; no secrets in logs/errors; rate limiting on sensitive endpoints | RBAC enforced across all admin endpoints; revenue rule correct; reports contain expected data; tax historical preservation; security headers present; rate limits active | PARTIAL — Local security/regression tests, dependency audits, RBAC and backup API audit checks passed. Public CORS and anonymous denials passed. Hosted proxy controls and protected configuration require access. |
| **T9.7** | Implement rate limiting on sensitive endpoints | T9.1, T9.2 | `slowapi` or equivalent: 10x/min auth endpoints; 60x/min other sensitive; IP-based tracking; 429 on exceed | `429` received after rate limit exceeded; legitimate requests continue; different endpoints have appropriate limits | VERIFIED — Auth IP limits and per-account limits exercised in SQLite. Shared rate-limit storage must be verified before running multiple backend workers. |
| **T9.8** | Write end-to-end tests (full user flows) | T1.6-T9.7 | Complete customer flow: register → browse → add to cart → checkout (payment) → order confirmed → kitchen → delivery → tracked; complete admin flow: login → manage → report → notify; verify all acceptance criteria from spec.md §272-291 | Full acceptance criteria verified; customer workflow tested; admin workflow tested; all 22+ acceptance criteria pass; no critical bugs | PARTIAL — Chrome passed local PostgreSQL staging journeys for all four roles and 120 route/viewport checks. A hosted Vercel preview with isolated Neon is still required. |
| **T9.9** | Security & deployment checklist | T9.1-T9.8 | Verify secure auth, secret handling, rate limits, CORS, backup/recovery, runtime and production deployment | Vercel frontend and FastAPI Services, environment, routing and Neon requirements documented; deployment checks must pass before release | PARTIAL — Both live Vercel services, API routing, flags and CORS passed public smoke. Exact project/alias settings, direct Neon validation, durable backup and hosted staging remain release gates. |

**Milestone 9 Release acceptance criteria:** All T9.x tasks pass; full test suite runs; all acceptance criteria from spec.md §272-291 verified; security measures implemented; deployment ready; e2e flows validated.

---

## Audit status

The 63 milestone rows count as **34 VERIFIED, 26 PARTIAL, 3 DEFERRED, 0 OPEN**. The three deferred rows are T7.2, T7.3, and T7.4. A task can verify its local scope while a separate hosted release gate remains open.

- Local PostgreSQL 17.12 passed 89 tests, including migration round trip, concurrency, and the logical backup/restore and retention drill. SQLite passed 84 with five environment-dependent skips. Direct TLS Neon is blocked by the saved connection’s test preflight.
- Locked TCP WebSocket and browser polling passed locally. Chrome passed 120 desktop, tablet, and mobile route checks. Frontend unit tests, ESLint, TypeScript and the production build passed.
- The audit started from GitHub `main` at `a66bdba`. Both production Vercel services passed public smoke. Hosted staging, the live deployment metadata, and durable private backup and recovery remain release gates.
- Delivery and weather are disabled in production. Pickup is the launch fulfillment mode.

## Final completion pass (2026-12-28, local)

This pass audited the existing `main` checkout (dirty worktree contained small frontend loading-state changes plus local artifact files). No secrets were committed. `docs/kitchen-workflow-decision.md` was preserved.

- **Code audit:** confirmed existing implementation for customer/admin/kitchen/staff flows, Argon2+JWT access/refresh sessions, refresh rotation/revocation, login lockout, RBAC/ownership checks, SSE order events, authenticated WebSockets, sandbox payment flow with idempotency, delivery/weather feature flags, MCP read-only tools, Cloudinary upload interface, Alembic migrations, Dockerfiles/compose, and Vercel service config.
- **Fix applied:** `frontend/src/components/operations-shell.tsx` type import adjusted (`ManagementSection`) so Next.js production type-check/build succeeds.
- **Backend tests (local):** `cd backend && uv run pytest -p no:cacheprovider -q` → **93 passed, 7 skipped** (0 failed). Skips are environment-dependent (real PostgreSQL/Neon, isolated backup restore DBs, locked wsproto TCP case as previously documented).
- **Frontend checks (local):** `npm run lint` exit 0; `npx tsc --noEmit` exit 0; `npm test` → **5 passed, 0 failed**; `npm run build` (Next.js 16.5.3 Turbopack) exit 0.
- **Not verified in this pass (blocked/no access):** live Vercel deployment promotion from this session, direct Neon migration/runtime against production credentials, hosted browser acceptance on preview/production, durable Vercel backup/restore runtime, and live provider credentials (Maps/weather/Cloudinary real uploads). These remain PARTIAL/BLOCKED by environment/access, not code absence.
- **Status summary (master prompt):** Core/bonus code paths are present in-repo; local validation is green with documented skips. Production deployment verification requires authorized Vercel/Neon access and must not be faked.

<details>
<summary>Original planning and review notes</summary>

The text below records the planning phase. Current results are in the Status column and the audit status above.

## Milestone Order Summary

| Milestone | Focus | Key Deliverables |
|---|---|---|
| **1** | Project Setup | Git repo, Next.js + TS + Tailwind, FastAPI + SQLAlchemy + PG, env vars, gitignore |
| **2** | Database Foundation | SQLAlchemy models, Alembic migrations, session management, seed data, schema validation |
| **3** | Auth & Authorization | Argon2 hashing, JWT tokens, RBAC middleware, refresh tokens, end-to-end auth flow |
| **4** | Menu & Ordering | Menu retrieval, order placement, modification, cancellation, tracking, order history |
| **5** | Inventory & Recipes | Recipe management, ingredient CRUD, transactional stock deduction, low-stock alerts, restoration rules |
| **6** | Payments & Kitchen | Cash payment methods, payment verification, FIFO kitchen queue, max 2 preparing, async processing |
| **7** | Delivery & Tracking | Delivery zones, per-km fees, max distance, weather estimates, WebSocket live tracking, customer tracking page |
| **8** | Admin Dashboard | Dashboard stats, support tickets, tax config, report generation, staff management, in-app notifications, Google Maps |
| **9** | Testing, Security & Deployment | Full pytest suite, auth tests, inventory tests, order/kitchen tests, admin tests, rate limiting, e2e flows, security checklist |

---

## Original planning notes

- [x] Create or update `docs/tasks.md` only — **DONE**
- [x] Do not create project folders — **Task descriptions reference but do not create project folders**
- [x] Do not initialize Next.js or FastAPI — **Milestone 1 tasks describe what to do, actual init happens in Build phase**
- [x] Do not install packages — **No package installation in tasks.md**
- [x] Do not write application code — **Tasks are descriptions; code written in Build phase**
- [x] Do not modify the existing CLI project — **`dhaba-starter` untouched on disk**
- [x] Do not change approved specifications — **All tasks reference approved spec.md and design docs**

---

### Original tasks review

### Overview
The `docs/tasks.md` has been created with 9 sequential milestones containing 63 independently verifiable tasks (T1.1 through T9.9). Each task includes Task ID, Description, Dependencies, Expected Outcome, and Validation Criteria. The breakdown covers all required areas: frontend, backend, database, authentication, inventory, ordering, payments, kitchen, delivery, tracking, and admin work. Automated tests and final acceptance validation are included in Milestone 9.

### Preserved Learning Objectives
All 7 original Python learning objectives from `dhaba-starter` are mapped to web equivalents:
- [x] Database management and sessions → T2.1-T2.6
- [x] Decorators: command, async timer and retry → T3.4, T6.3, T9.2-T9.7
- [x] Registration and authentication → T3.1-T3.7
- [x] Menu and order management → T4.1-T4.7
- [x] Payment and weather services → T6.1-T6.4
- [x] Async kitchen processing with PostgreSQL queue locking and staff transitions → T6.3-T6.4
- [x] Sales reports and JSON output → T8.4, T9.4

### Key Design Decisions Preserved in Tasks
- FastAPI WebSockets for live updates (T7.5)
- PostgreSQL-backed FIFO kitchen queue (T6.3)
- Maximum two simultaneously preparing orders (T6.3)
- Dedicated Weather API via `WEATHER_URL` env var (T7.4)
- Google Maps Platform for distance calculation (T8.5)
- WhatsApp/SMS notifications out of V1 scope (T8.5, noted as 400 if requested)
- PDF/Excel exports optional with JSON fallback (T8.4)

### Unresolved Issues / Assumptions (Carried from Design Review)
1. **Weather API provider** not selected (T7.4 — configurable via `WEATHER_URL` env var)
2. **Google Maps integration approach** not detailed (T8.5 — static calculation or API call)
3. **Notification providers** not selected (T8.5 — in-app only for V1; WhatsApp/SMS rejected with 400)
4. **Report generation libraries** not selected (T8.4 — JSON fallback if weasyprint/openpyxl unavailable in Build)
5. **WebSocket library** not decided (socket.io vs native — T7.5, implementation choice in Build phase)
6. **FIFO queue mechanism** (database ORDER BY + SELECT FOR UPDATE vs Redis — T6.3, design choice in Build)
7. **Customer review system** design (not separate milestone; may integrate with support tickets)
8. **Backup strategy** (documented in T9.9; infrastructure choice in Build phase)

### Milestone Flow Verification
The sequential milestone order follows the approved workflow:
**Spec → Review → Design → Review → Tasks → Build → Validate**

Each milestone builds on previous ones, with dependencies explicitly listed. No milestone introduces unapproved features. All work preserves the existing `dhaba-starter` CLI project unchanged.

### Historical build approval request
**Approval requested:** Proceed with **Build Phase** after Tasks review approval.

The Tasks phase will complete all T1.1-T9.9 tasks, after which the Build phase begins implementation. No coding has begun yet — `docs/tasks.md` is a planning document with descriptions and validation criteria only. Actual implementation begins in Build phase with all design documentation (`docs/architecture.md`, `docs/database.md`, `docs/api-design.md`) and task breakdowns approved and ready.

**Please confirm approval to proceed to Build Phase, or request adjustments to any tasks, milestones, or unresolved issues.**

</details>

### Vercel deployment plan update ? 2026-12-27

The deployment target is one Vercel project with `frontend/` Next.js and `backend/` FastAPI Services, plus Neon PostgreSQL. Vercel Services are Beta. See [deployment configuration](deployment.md) for the service routing, Python 3.12 entrypoint, execution duration, environment variables, and backup design blocker. This planning update does not change task verification counts or record a deployment.

### Historical Vercel backup and regression update — 2026-12-27

T9.9 remains PARTIAL. The Vercel backup design is documented as Schedule → durable Queue → Daemon worker → private Blob, with isolated restore and verify-before-retention-delete safeguards. It is not implemented or tested. The existing local-directory backup and synchronous admin restore code must not be represented as Vercel-ready. Local backend regression executed from `backend/`: `python -m pytest -p no:cacheprovider -q -rs --tb=short` — 78 passed, 6 skipped, 0 failed. Skips: four real PostgreSQL cases because no authorized isolated `dhaba_test` URL was available; one isolated backup restore case because two dedicated databases/private storage were unavailable; one TCP WebSocket case because locked `wsproto` was not installed. Frontend: `npm test` 5 passed; `npm run lint`, `npx tsc --noEmit`, and `npm run build` passed. These results do not verify Neon concurrency, deployed WSS, backup recovery, or interactive browser journeys. The task-row audit on 2026-12-27 counts 34 VERIFIED, 26 PARTIAL, 3 DEFERRED, 0 OPEN across 63 rows.

### Backup investigation and recovery drill (2026-12-28)

- The backend suite passed all 100 tests with PostgreSQL 17.12 bound to localhost and separate databases for API tests, backup source and restore. The drill covered archive corruption, retention, replacement of a corrupt same-day backup with retention disabled, and restoration of record counts and relationships into an empty target. The frontend unit suite passed all 5 tests.
- At the time of the drill, the Vercel API had no connected private Blob store or dedicated backup and restore database settings. Its Hobby plan and subdirectory project root blocked the documented Daemon topology. [Deployment findings](deployment.md#backup-limitation-and-vercel-only-architecture)

### Vercel backup storage provisioning

- Vercel reported `dhaba-express-backups` active and connected to the API project's Production environment only. A synthetic private Blob upload and read-back matched its SHA-256 checksum. The API project remains on Hobby with `backend/` as its root. The worker, scheduling, retention and hosted restore drill remain pending. [Deployment findings](deployment.md#backup-limitation-and-vercel-only-architecture)
- Local backend regression passed 94 tests. Seven tests requiring dedicated PostgreSQL databases were skipped, including the isolated backup and recovery drill.

### Search and homepage layout checks (2026-12-28)

- Frontend unit tests passed 5 tests. Lint and the production build passed. Backend regression passed 94 tests with 7 PostgreSQL-dependent tests skipped because dedicated databases were unavailable.
- Local Chrome checks passed for the homepage image and menu search at widths of 320, 390, 820, 834, 1024 and 1440 pixels. The audit search also passed at 320, 390 and 820 pixels with mocked API responses. The full end-to-end browser journey was not completed.
