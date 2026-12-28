# Dhaba Express V1 — REST API Design

## Reduced-scope launch configuration

`GET /api/v1/config/features` is a public, unauthenticated response that includes `delivery_enabled` and `weather_estimates_enabled`. `/config/features` is the first-party compatibility alias. Delivery is advertised when `DELIVERY_ENABLED` is true and both `GOOGLE_MAPS_API_KEY` and `RESTAURANT_ADDRESS` are set. When delivery is unavailable, checkout offers pickup. With weather disabled, the estimate endpoint returns `503` and tracking includes no delivery estimate. See [deployment configuration](deployment.md).

## 1. Overview
This document defines the REST API endpoints for the Dhaba Express V1 full-stack web application. The API is built with **Python + FastAPI** and follows REST conventions. All endpoints use **JWT authentication** (Bearer token in `Authorization` header) except public auth endpoints.

The design maps the original `dhaba-starter` CLI learning objectives to web API endpoints, preserving the core concepts while adapting to the new architecture.

---

## 2. Authentication Design

| Aspect | Design |
|---|---|
| **Auth Scheme** | JWT (JSON Web Token) via `Authorization: Bearer <token>` header |
| **Token Acquisition** | `POST /auth/login` → returns access token + refresh token |
| **Password Hashing** | Argon2 (via `argon2-cffi`); never store plain passwords |
| **Token Lifetime** | Access token: 15 minutes; Refresh token: 7 days |
| **Role-Based Access** | The endpoint checks the authenticated account's current database role and active status. |
| **Public Endpoints** | Registration, sign-in, token refresh, public menu reads and service metadata. Protected endpoints require an access token. |
| **Auth Header** | `Authorization: Bearer <access_token>` on all protected routes|
| **Rate Limiting** | 10x/minute on auth endpoints; 60x/minute on other sensitive endpoints|

Authentication endpoints and requests carrying an Authorization header return `Cache-Control: no-store`. API responses also set `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy`.

---

## 3. API Versioning
Business REST routes are versioned under `/api/v1/`. Authentication remains under `/auth`, and the order WebSocket remains under `/ws`. For compatibility, the business routers also serve unversioned aliases that are omitted from OpenAPI; the current first-party frontend uses these aliases, while new external clients should use the documented `/api/v1/` paths. This allows future V2 features without breaking existing clients.

**Base URL:** `https://api.dhabexpress.com/v1/`

**Example:** `GET /api/v1/customers/orders`

---

## 4. Public Endpoints (No Auth Required)

### 4.1 `POST /auth/register`
Register a new user account.

| Field | Type | Required | Description |
|---|---|---|---|
| `username` | string | Yes | Login username (3-50 chars)|
| `email` | string | Yes | Valid email address|
| `password` | string | Yes | Minimum 8 characters|

**Response (201):**
```json
{
  "id": "uuid",
  "username": "customer1",
  "email": "customer1@example.com",
  "role": "customer",
  "created_at": "ISO timestamp"
}
```

**Errors:**
- `400`: Username taken or invalid input
- `422`: Validation failed

---

### 4.2 `POST /auth/login`
Authenticate user and receive JWT tokens.

| Field | Type | Required | Description |
|---|---|---|---|
| `username` | string | Yes | Login username|
| `password` | string | Yes | User password|

**Response (200):**
```json
{
  "access_token": "jwt.token.string",
  "token_type": "bearer",
  "expires_in": 900,  // seconds (15 min)
  "refresh_token": "refresh.token.string",
  "user": {
    "id": "uuid",
    "username": "customer1",
    "role": "customer"
  }
}
```

**Errors:**
- `401`: Wrong username or password (never reveals which part is wrong — security by obscurity)
- `422`: Validation failed

---

### 4.3 `POST /auth/refresh-token`
Refresh access token using refresh token.

| Field | Type | Required | Description |
|---|---|---|---|
| `refresh_token` | string | Yes | Valid refresh token |

**Response (200):**
```json
{
  "access_token": "new.jwt.token",
  "token_type": "bearer",
  "expires_in": 900
}
```

**Errors:**
- `401`: Invalid or expired refresh token

---

## 5. Customer Endpoints (Require `role: customer` JWT)

### 5.1 `GET /api/v1/menu/categories`
Retrieve all menu categories with food items.

**Query Parameters:**
- `available_only` — boolean, default true (filter `is_available = true`)

**Response (200):**
```json
[
  {
    "id": "uuid",
    "name": "Main Course",
    "description": null,
    "is_active": true,
    "foods": [...]
  }
]
```

---

### 5.2 `GET /api/v1/menu/foods`
Retrieve food items with filtering and search.

**Query Parameters:**
- `category_id` — UUID (filter by category)
- `available_only` — boolean, default true
- `search` — string (search in name, description)
- `min_price`, `max_price` — integer (cents)

**Response (200):** Paginated list of food items with customization options.

---

### 5.3 `GET /api/v1/menu/foods/{food_id}`
Retrieve a single food item with full customization options.

**Path Parameters:**
- `food_id` — UUID

**Response (200):**
```json
{
  "id": "uuid",
  "name": "Chicken Karahi",
  "description": "Traditional Pakistani curry",
  "price": 1200,
  "cook_seconds": 120,
  "is_available": true,
  "customizations": [
    {
      "id": "uuid",
      "name": "Extra Chili",
      "price_delta": 50,
      "is_required": false
    }
  ]
}
```

---

### 5.4 `POST /api/v1/orders`
Place a new order.

**Request Body:**
```json
{
  "items": [
    {
      "food_id": "uuid",
      "quantity": 2,
      "portion_size": "large",
      "customization_ids": ["uuid", "uuid"]
    }
  ],
  "pickup_delivery": "delivery",  // or "pickup"
  "delivery_address": "123 Main St, City",  // NULL if pickup
  "portion_size_preference": "regular"  // optional override per item
}
```

**Response (201):**
```json
{
  "id": "uuid",
  "status": "waiting",
  "total_cents": 45000,
  "subtotal_cents": 40000,
  "tax_cents": 5250,
  "delivery_fee_cents": 3750,
  "created_at": "ISO timestamp"
}
```

**Validation Errors (400):**
- Insufficient ingredients → `400` with message "Insufficient stock for one or more ingredients"
- Invalid customization combinations → `400`
- Portion size not available for this item → `400`
- Maximum 20 quantity per item → `400`

The server automatically confirms a valid order and creates a pending cash payment in the same transaction. The response may already show `waiting`. Advance cash orders wait for verification before preparation.

Delivery checkout requires a validated route and distance from the configured Maps provider. An address outside the service radius returns `400`. Provider unavailability or an invalid provider result returns `503` and leaves pickup available.

---

### 5.5 `GET /api/v1/orders`
Retrieve current user's orders with optional status filtering.

**Query Parameters:**
- `status` — filter by order status enum
- `skip` — pagination offset (default 0)
- `limit` — pagination limit (default 20, max 100)

**Response (200):** Paginated list of order summaries.

---

### 5.6 `GET /api/v1/orders/{order_id}`
Retrieve a single order with full details including items.

**Path Parameters:**
- `order_id` — UUID

**Response (200):** Full order details with items, payment status, and tracking info.

---

### 5.7 `POST /api/v1/orders/{order_id}/modify`
Modify an order before preparation starts.

**Path Parameters:**
- `order_id` — UUID

**Request Body (optional fields):**
```json
{
  "quantity": 3,  // new quantity
  "customization_ids": ["uuid"]  // replace customizations
}
```

**Errors:**
- `400`: Order already in preparing status or later (modifications not allowed after preparation begins)
- `404`: Order not found or not belonging to user

---

### 5.8 `POST /api/v1/orders/{order_id}/cancel`
Cancel an order.

**Cancellation Rules:**
- **Before preparation starts**: Full refund + automatic ingredient restoration
- **After preparation begins**: No automatic restoration; order status → `cancelled`

**Response (200):**
```json
{
  "id": "uuid",
  "status": "cancelled",
  "refund_cents": 0,  // cash: no refund, payment remains pending/verified
  "ingredients_restored": true  // only if before preparation
}
```

The response includes the order summary and both cancellation fields. The stock outcome is saved with the order and returned on a repeated cancellation. For a cancellation recorded before this field was introduced, `ingredients_restored` is `null` because the previous outcome cannot be reconstructed reliably. `refund_cents` reports the amount returned by this endpoint. Cash already received requires staff reconciliation.

**Errors:**
- `400`: Cannot cancel order in final statuses (delivered, picked_up)
- `404`: Order not found

---

### 5.9 `GET /api/v1/orders/{order_id}/track`
Retrieve order tracking info for live updates.

**Path Parameters:**
- `order_id` — UUID

**Response (200):**
```json
{
  "order_id": "uuid",
  "current_status": "preparing",
  "last_updated": "ISO timestamp",
  "estimated_preparation_seconds": 120,
  "preparation_block_reason": null,
  "estimated_delivery_minutes": 35,
  "is_live": true
}
```

---

### 5.10 `POST /api/v1/support/tickets`
Submit a new support ticket.

| Field | Type | Required | Description |
|---|---|---|---|
| `subject` | string | Yes | Ticket subject (3-100 chars)|
| `message` | string | Yes | Ticket description|

**Response (201):** Ticket created with `status: "open"`.

---

### 5.11 `GET /api/v1/support/tickets`
Retrieve current user's support tickets.

**Query Parameters:**
- `status` — filter by ticket status

**Response (200):** Paginated list of tickets.

---

### 5.12 `GET /api/v1/support/tickets/{ticket_id}`
Retrieve a single ticket with admin replies.

**Path Parameters:**
- `ticket_id` — UUID

---

## 6. Admin Endpoints (Require `role: admin` JWT)

### 6.1 `GET /api/v1/admin/dashboard/stats`
Retrieve key statistics for admin dashboard.

**Response (200):**
```json
{
  "total_orders": 1234,
  "orders_by_status": {
    "placed": 120,
    "confirmed": 890,
    "preparing": 23,
    "ready": 12,
    "out_for_delivery": 15,
    "delivered": 95,
    "picked_up": 8,
    "cancelled": 14,
    "rejected": 5
  },
  "total_revenue_cents": 4567890,
  "average_order_value_cents": 3690,
  "low_stock_ingredients": 4
}
```

---

### 6.2 `GET /api/v1/admin/orders`
Admin: Retrieve all orders with filtering and status updates.

**Query Parameters:**
- `status` — filter by order status
- `user_id` — filter by customer
- `skip`, `limit` — pagination

**Response (200):** Paginated list of full order details.

---

### 6.3 `PUT /api/v1/admin/orders/{order_id}/status`
Admin: Update order status.

**Path Parameters:**
- `order_id` — UUID

**Request Body:**
```json
{
  "status": "preparing"  // or any valid status
}
```

**Valid Status Transitions:**
- Checkout automatically confirms valid orders and places them in `waiting`.
- `waiting` → `preparing` requires the first eligible FIFO order and a free stove. Advance cash must be Verified or Paid.
- `preparing` → `cooked`
- `cooked` → `ready`
- `ready` → `out_for_delivery` for delivery or `picked_up` for pickup, recorded by an administrator.
- `out_for_delivery` → `delivered`
- Any status → `cancelled` (admin only, before delivered/picked_up)
- Any status → `rejected` (admin only)

**Response (200):** Updated order summary.

**Errors:**
- `400`: Invalid status transition
- `403`: User is not admin
- `404`: Order not found
- `409`: Advance cash verification or a payment record is required, the order is behind another eligible order, or the stove limit has been reached.

---

### 6.4 `GET /api/v1/admin/ingredients`
Admin: View all ingredients with current stock and low-stock alerts.

**Response (200):** List of ingredients with `current_stock`, `minimum_stock`, `is_low_stock` flag.

---

### 6.5 `PUT /api/v1/admin/ingredients/{ingredient_id}`
Admin: Update ingredient stock.

**Request Body:**
```json
{
  "current_stock": 150,
  "minimum_stock": 20
}
```

**Response (200):** Updated ingredient record.

**Errors:**
- `400`: Stock cannot be negative; minimum stock must be >= 0

---

### 6.6 `GET /api/v1/admin/recipes`
Admin: View all recipe configurations (ingredient requirements per food).

**Response (200):** List of all recipes with ingredient quantities.

---

### 6.7 `PUT /api/v1/admin/recipes/{food_id}`
Admin: Update recipe (ingredient requirements) for a food item.

**Request Body:**
```json
{
  "recipes": [
    {
      "ingredient_id": "uuid",
      "base_quantity": 200,
      "adjust_per_portion": 50,
      "adjust_per_customization": 25
    }
  ]
}
```

---

### 6.8 `GET /api/v1/admin/menu/foods`
Admin: Full menu management (CRUD on food items).

**Query Parameters:**
- `available_only`, `search`, `category_id` — filtering

**Response (200):** Paginated list of food items with current customizations.

---

### 6.9 `POST /api/v1/admin/menu/foods`
Admin: Create new food item.

**Request Body:**
```json
{
  "category_id": "uuid",
  "name": "Garlic Naan",
  "description": "Freshly baked naan with garlic",
  "price": 4000,  // cents
  "cook_seconds": 30,
  "customizations": [
    {
      "name": "Extra Cheese",
      "price_delta": 100,
      "is_required": false
    }
  ]
}
```

---

### 6.10 `PUT /api/v1/admin/menu/foods/{food_id}`
Admin: Update food item (price, availability, description).

---

### 6.11 `DELETE /api/v1/admin/menu/foods/{food_id}` (soft delete)
Mark food as `is_soft_deleted = true` (not visible on customer menu, preserved for history).

---

### 6.12 `GET /api/v1/admin/staff`
Admin: View all staff accounts (kitchen_staff role).

**Response (200):** List of staff users (excluding password hashes).

---

### 6.13 `POST /api/v1/admin/staff`
Admin: Create new staff account.

**Request Body:**
```json
{
  "username": "kitchen_01",
  "email": "kitchen01@dhabexpress.com",
  "role": "kitchen_staff",
  "password": "string"  // will be hashed on creation
}
```

**Constraint:** Only admin can create/deactivate staff accounts (spec.md §67).

---

### 6.14 `DELETE /api/v1/admin/staff/{staff_id}` (soft deactivate)
Deactivate staff account (set `is_active = false`).

---

### 6.15 `GET /api/v1/admin/taxes`
Admin: Get current tax configuration.

**Response (200):**
```json
{
  "tax_percentage": 5,  // percent
  "is_active": true
}
```

---

### 6.16 `PUT /api/v1/admin/taxes`
Admin: Update tax percentage.

**Request Body:**
```json
{
  "tax_percentage": 7  // new percentage
}
```

**Constraint:** Tax appears separately in order summary; historical orders retain original calculation.

---

### 6.17 `GET /api/v1/admin/delivery-zones`
Admin: View all delivery zones with pricing.

**Response (200):** List of delivery zones.

---

### 6.18 `POST /api/v1/admin/delivery-zones`
Admin: Create new delivery zone.

**Request Body:**
```json
{
  "name": "Koramangala",
  "max_distance_km": 5,
  "rate_per_km": 200,  // cents per km
  "min_fee_cents": 500  // minimum fee
}
```

---

### 6.19 `PUT /api/v1/admin/delivery-zones/{zone_id}`
Admin: Update delivery zone configuration.

### `POST /api/v1/admin/delivery-zones/quote`

Administrators can submit `{"address":"<public landmark or delivery address>"}` to verify the same mapped distance, active zone and fee used at checkout. This leaves orders and zone configuration untouched. A verified quote returns `200`. An address outside the active service area or without a route returns `400`. Disabled delivery or an unavailable provider returns `503`.

For a delivery release, configure the Google Routes API key, restaurant address and an active delivery zone. Run the quote against the candidate API with `DELIVERY_ENABLED=true` before promoting it. Existing Google projects with Distance Matrix access can set `GOOGLE_MAPS_DISTANCE_URL` to retain their legacy integration. [Google Routes API](https://developers.google.com/maps/documentation/routes/compute-route-over)

---

### 6.20 `GET /api/v1/admin/reports`
Admin: Generate reports (revenue, best-sellers, ingredient consumption).

**Query Parameters:**
- `date_from` — ISO date string (optional)
- `date_to` — ISO date string (optional)
- `format` — `"pdf"` or `"excel"` (optional, default: summary JSON)

**Response:** Report in requested format.

**Report Contents:**
- Total orders (successful delivered/picked-up only)
- Revenue (successful orders only — per acceptance criteria §228-230)
- Best-selling items
- Sales trends (daily/weekly)
- Ingredient consumption
- Inventory status
- Payment reports

---

### 6.21 `GET /api/v1/admin/analytics`
Admin: Detailed analytics dashboard data.

**Query Parameters:**
- `period` — `"day"`, `"week"`, `"month"`, `"year"`

**Response (200):** Structured analytics data for dashboard visualization.

---

### 6.22 `POST /api/v1/admin/notifications/send`
Admin: Send notification to customer(s).

**Request Body:**
```json
{
  "target_users": ["uuid", "uuid"],  // optional: specific users; null = all relevant
  "type": "in_app",
  "title": "Order #123 delivered",
  "message": "Your order has been delivered. Thank you for ordering!"
}
```

**Response (202):** In-app notifications stored with the broadcast audit entry. The response includes `recipient_count`. Unsupported delivery channels return `400`.

### 6.23 Administrator backup endpoints

- `GET /api/v1/admin/backups` lists archives with valid metadata and a corresponding file of the expected size. Each entry includes `id`, `created_at` and `size_bytes`.
- `POST /api/v1/admin/backups` creates an archive from the configured PostgreSQL source. It records the administrator action and returns the archive entry with `201`.
- `POST /api/v1/admin/backups/{backup_id}/restore` accepts `destination_database` and verifies that it matches the configured empty `_restore_test` target. Metadata, file size and SHA-256 are checked before restoration. The successful response includes the verified `record_counts`. A rejected or failed backup or restore returns `503` and records a failure audit event. Non-administrators receive `403`.

Complete a live recovery drill before relying on these endpoints for release acceptance. [Recovery runbook](release-runbook.md#daily-backup-and-isolated-recovery)

---

## 7. Kitchen Endpoints (Require `role: kitchen_staff` JWT)

### 7.1 `GET /api/v1/kitchen/queue`
Kitchen: View waiting orders in FIFO queue.

**Response (200):** Orders with status `waiting`, ordered by confirmation time with creation time and ID as tie-breakers. `preparation_block_reason` explains a payment hold. `estimated_preparation_seconds` is an estimate derived from the ordered dishes. The first row without a hold is eligible to start when a stove is free.

---

### 7.2 `POST /api/v1/kitchen/orders/{order_id}/start`
Kitchen: Start processing an order (transition from `waiting` → `preparing`).

**Constraints:**
- Max 2 orders can be `preparing` simultaneously (enforced by backend)
- FIFO starts the oldest confirmed order whose payment method permits preparation. Advance cash orders must be Verified or Paid.
- If 2 orders already preparing, this request returns `409` with "Kitchen at capacity"

**Response (200):** Updated order status.

**Errors:**
- `409`: Kitchen at capacity (2 orders already preparing)
- `409`: Advance cash verification or a payment record is required, or an older eligible order is waiting.
- `400`: Order not in `waiting` status

---

### 7.3 `POST /api/v1/kitchen/orders/{order_id}/update-status`
Kitchen: Update order preparation status.

**Request Body:**
```json
{
  "status": "cooked"
}
```

Use `cooked` when cooking is complete, then `ready` after packing. The start endpoint alone moves `waiting` to `preparing`. Every accepted staff transition records the actor, prior status and resulting status and creates one customer notification. Cooking estimates and reminders cannot advance an order.

---

### 7.4 `GET /api/v1/kitchen/status`
Kitchen: Get current kitchen status (how many orders preparing, waiting, etc.).

**Response (200):**
```json
{
  "orders_preparing": 2,
  "orders_waiting": 5,
  "max_simultaneous_preparing": 2
}
```

---

### 7.5 Cash desk endpoints

These endpoints require an administrator JWT or a kitchen-staff JWT with `can_verify_cash`.

- `GET /api/v1/payments/pending` lists pending and verified payments on active or fulfilled orders.
- `POST /api/v1/payments/verify/{payment_id}` verifies and records cash received now, then marks the payment Paid. Use `?record_only=true` to record receipt and leave the payment Verified. A later call finalizes a verified receipt without replacing its recording actor or receipt timestamp.
- `POST /api/v1/payments/reconcile` verifies and records cash received earlier. Enter the actual receipt time with a UTC offset. The amount must equal the order and payment totals. A cancelled or rejected order can be reconciled only for cash received before cancellation or rejection.

```json
{
  "order_id": "00000000-0000-4000-8000-000000000001",
  "amount_cents": 12500,
  "received_at": "2026-12-26T15:30:00+05:00"
}
```

The staff response provides the order reference, amount, payment method, verification status, `receipt_recorded_by`, actual `received_at` and `receipt_status` (`recorded` or `reconciled`). It returns `403` for unauthorized users, `404` for a missing order or payment, `400` for a mismatched amount or invalid receipt time, and `409` for a conflicting receipt. An exact reconciliation replay returns the original receipt without a new history entry or notification. The audit log records receipt details and the staff actor. Payment processing leaves order status independent.

## 8. WebSocket Endpoints

### 8.1 `WS /ws/orders/{order_id}`
Real-time order status updates for a specific order.

**Connection:** The browser offers the `dhaba-orders` subprotocol followed by its access token. The server selects `dhaba-orders` and verifies the active account, order ownership and allowed origin. An access-token cookie is also supported. Query tokens require explicit `WS_ALLOW_QUERY_TOKEN` configuration.

**Message Flow:**
- Server sends initial status upon connection
- Server broadcasts status changes as they occur:
  ```json
  {
    "order_id": "uuid",
    "status": "preparing",
    "updated_at": "ISO timestamp",
    "preparation_block_reason": null,
    "estimated_preparation_seconds": 120
  }
  ```
- Client can reconnect and receive latest status
- No manual page refresh necessary

**Error Handling:**
- Invalid/expired token → close connection
- Order not found → close connection
- An unexpected client message closes the connection with code `1008`.
- Database failure on an open WebSocket → close with code `1011`. The browser retries temporary tracking errors with backoff.
- Disconnect/reconnect → client receives latest persisted status from DB

---

## 9. Error Response Format

All API errors follow a consistent format:

```json
{
  "detail": "Human-readable error message",
  "error_code": "ERR_CODE",  // optional, machine-readable
  "path": "/api/v1/orders",  // optional, the route that errored
  "timestamp": "ISO 8601 timestamp"
}
```

**Standard HTTP Error Codes:**
- `400`: Bad request — validation, business rule violation
- `401`: Unauthorized — missing/invalid JWT
- `403`: Forbidden — insufficient role privileges
- `404`: Not found — resource doesn't exist or not owned by user
- `409`: Conflict — e.g., kitchen at capacity, invalid status transition
- `422`: Validation failed — request schema validation
- `429`: Too many requests — rate limit exceeded
- `500`: Internal server error — unexpected condition

**Error Mapping Summary:**

| Business Rule | HTTP Status | Error Code (suggested) |
|---|---|---|
| Insufficient ingredients | 400 | INSUFFICIENT_STOCK |
| Order modification after prep starts | 400 | MODIFICATION_NOT_ALLOWED |
| Kitchen at capacity (2 preparing) | 409 | KITCHEN_FULL |
| Invalid status transition | 400 | INVALID_TRANSITION |
| Advance payment not verified | 409 | Payment verification required before preparation |
| User not authorized for role | 403 | INSUFFICIENT_PERMISSIONS |
| Order not found or not owned | 404 | ORDER_NOT_FOUND |
| Invalid customization for item | 400 | INVALID_CUSTOMIZATION |
| Weather API unavailable | 503 | WEATHER_UNAVAILABLE |
| Rate limit exceeded | 429 | RATE_LIMIT_EXCEEDED |

---

## 10. Mapping Original Learning Objectives to Web API

| CLI Learning Objective | Web API Equivalent |
|---|---|
| **Database management and sessions** | SQLAlchemy engine + async session management; `get_db()` dependency injection; session lifecycle per request|
| **Decorators: command, async timer and retry** | - `@app.get("/path")` → FastAPI route decorators<br>- `async_timer` → Middleware/logging for request timing<br>- `retry` → Decorator or utility for retrying flaky external API calls (payment company, weather)|
| **Registration and authentication** | `POST /auth/register`, `POST /auth/login`; JWT issuance; Argon2 password hashing; RBAC middleware|
| **Menu and order management** | `GET /menu/categories`, `GET /menu/foods`, `POST /orders`, `GET /orders/{id}`; Full CRUD on menu items, order status transitions|
| **Payment and weather services** | `POST /payments/verify` (cash verification workflow); `GET /weather/estimate`; `httpx2` client for external API calls|
| **Async kitchen processing** | `POST /kitchen/orders/{id}/start` uses a PostgreSQL transaction lock to enforce FIFO eligibility and the two-stove limit. Staff record physical transitions. |
| **Sales reports and JSON output** | `GET /admin/reports?format=json`; `GET /admin/reports?format=pdf`/excel; `GET /admin/analytics`; Report generation from order data|

---

## 11. API Rate Limiting (Sensitive Endpoints)

| Endpoint | Rate Limit |
|---|---|
| `POST /auth/register` | 5 attempts/minute per IP |
| `POST /auth/login` | 10 attempts/minute per IP |
| `POST /auth/refresh-token` | 5 attempts/minute per IP |
| `GET /api/v1/orders/{id}/track` | 60 requests/minute per user |
| `PUT /api/v1/admin/orders/{id}/status`, cash verification or reconciliation, and backup/recovery writes | 30 combined requests/minute per authorized account by default |
| `POST /admin/notifications/send` | 10 requests/minute per admin |
| All other endpoints | 60 requests/minute per authenticated user |

Rate limiting uses `slowapi` or equivalent middleware with IP-based tracking. Extremely sensitive endpoints (auth) have stricter limits.

---

## 12. OpenAPI/Swagger Documentation
- FastAPI automatically generates OpenAPI schema at `/openapi.json`
- Swagger UI at `/docs` — for developer testing
- ReDoc at `/redoc` — for API reference
- All endpoints have descriptive summaries, descriptions, and response models
- Security schemes defined for JWT Bearer authentication
