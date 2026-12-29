# Dhaba Express — V1 Specification

> 29 December 2026 scope change: the in-app backup and restore feature and its HTTP routes are removed at the owner's request. References below to administrator backup controls and daily in-app backups describe the earlier scope, not current release requirements. Operators remain responsible for independently configured database recovery.

**Status:** V1 completion requirements
**Project Type:** Full-stack restaurant ordering web application  
**Development Method:** Spec-Driven Development (SDD)

## 1. Project Overview

Dhaba Express is a complete restaurant ordering and management system.

Customers can register, browse food, customize orders, select delivery or pickup, track orders live, and pay using cash.

Restaurant administrators can manage food, ingredients, orders, staff, customers, payments, delivery, reports and support tickets.

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js + TypeScript |
| Styling | Tailwind CSS |
| Backend | Python + FastAPI |
| Database | PostgreSQL (Neon) |
| ORM | SQLAlchemy |
| Validation | Pydantic |
| Authentication | JWT + Argon2 |
| Live updates | WebSockets |
| Maps | Google Maps Platform |
| Weather | Dedicated Weather API |
| Async processing | Python asyncio |
| Deployment | Vercel + Python backend hosting |
| Testing | Pytest + frontend testing |

Tavily is not the weather provider. Weather integration will use a dedicated weather service.

## 3. User Roles

### Customer
- Register and log in.
- Browse menu.
- Customize food.
- Place orders.
- Select delivery or pickup.
- Track live order status.
- View order history.
- Submit verified reviews.
- Create support tickets.

### Admin
- Manage menu and prices.
- Manage ingredients and recipes.
- Manage inventory and stock alerts.
- Manage orders and payments.
- Manage delivery configuration.
- Manage staff accounts.
- Moderate customer reviews.
- Manage support tickets.
- View analytics and export reports.
- Configure taxes and delivery charges.
- Manage database backups.

### Kitchen Staff
- View waiting orders.
- Process orders.
- Update preparation status.
- Access only authorized staff functionality.

Only the admin can create and deactivate staff accounts.

## 4. Customer Ordering

- Use the same brand and interaction rules across the storefront, ordering, account and operations screens. Provide labelled, keyboard-operable forms, filters and dialogs with visible focus and status feedback.
- Customers can open a dish directly from the menu and edit its quantity, portion and available extras in the bag before checkout. Checkout remains the authority for prices, availability and totals.
- Show available preparation estimates and elapsed time using recorded timestamps. Kitchen and staff reminders may be local to the operator's browser. Order and task progress require authorized staff actions.

- Customer registration and login are required.
- Customers can add multiple dishes to their cart.
- Customers can select portion sizes and extras.
- Each customization can have an additional price.
- Customer can modify an order before preparation starts.
- Modifications are not allowed after preparation begins.
- Customers can select delivery or pickup.
- Checkout displays item totals, customization charges, tax and delivery fee.

## 5. Order Management

### Order confirmation
- Orders are automatically confirmed after all validation checks pass.
- Confirmed orders enter the waiting queue. An advance cash order waits for authorized verification before kitchen staff can start preparation.
- Admin can reject or cancel an order.

### Order statuses
- Confirmed
- Waiting
- Preparing
- Cooked
- Ready
- Out for Delivery
- Delivered
- Picked Up
- Cancelled
- Rejected

### Kitchen rules
- Maximum two orders can be preparing simultaneously.
- Additional confirmed orders remain in the waiting queue.
- FIFO: the oldest confirmed order that is eligible for preparation starts first. An unverified advance cash order remains visible on hold and re-enters FIFO eligibility using its original confirmation time once verified.
- Kitchen processing must be asynchronous.
- Failure of one order must not stop other orders.
- Authorized kitchen staff record preparation started, cooked, and ready. Authorized fulfillment staff record dispatch, delivery or pickup handoff. The roles configured for these actions are kitchen staff or administrators for kitchen transitions, and administrators for dispatch and handoff.
- Use timers for estimated cooking and delivery times and reminders. Only a valid staff action can record cooking progress, dispatch, handoff, or receipt of cash.
- Record the staff actor and transition in audit history. Customer status and in-app notifications follow committed system events and staff actions.

## 6. Inventory Management

### Ingredient inventory
- Admin can create and manage ingredients.
- Admin can configure quantities and units.
- Admin can define recipes for every food item.
- Ingredient stock is automatically deducted when an order is accepted.
- Portion size affects ingredient deduction.
- Extra toppings and customizations adjust ingredient consumption.
- Orders cannot be confirmed if required ingredients are insufficient.
- Customer receives an unavailable-item message.

### Cancellation rules
- Cancellation before preparation: automatically restore deducted ingredients.
- Cancellation after preparation begins: no automatic restoration.
- Admin can manually adjust stock.

### Low-stock alerts
- Admin configures minimum stock levels.
- System automatically alerts when stock reaches or falls below the threshold.

## 7. Payment Management

V1 supports cash payments only.

### Payment methods
1. Advance cash deposit at restaurant.
2. Cash on delivery.
3. Cash at pickup counter.

### Payment verification
- Orders are automatically confirmed before advance cash verification.
- Advance cash remains Pending until an authorized cash operator verifies receipt. Preparation may begin when it is Verified or Paid. Cash on delivery and cash at pickup may enter preparation while Pending.
- An administrator or kitchen staff member with cash verification permission records cash received. The operator can verify the receipt first and then mark it Paid, or perform both actions together. The first accepted receipt produces one customer notification.
- Customer cannot mark their own payment as Paid.

Payment status must be maintained separately from order status.

### Cash reconciliation

When cash was received earlier and is missing from the payment record, an authorized cash operator reconciles it by order reference, full payment amount and actual receipt time. Store the order's cash method, receipt amount, recording staff member, receipt timestamp and verification or reconciliation status. Preserve the staff audit trail, reject conflicting duplicates, and return the existing receipt for an identical repeated reconciliation. For a cancelled or rejected order, staff may reconcile cash received before the cancellation or rejection. Physical cash reimbursement follows the restaurant's separate reconciliation procedure.

## 8. Delivery Management

- Customer selects delivery or pickup.
- Map-based distance calculation.
- Require a valid mapped distance to confirm a delivery fee and service radius. Offer pickup when the distance provider cannot validate the route.
- Admin configures maximum delivery distance.
- Orders outside the delivery limit cannot use delivery.
- Pickup remains available.
- Admin configures per-kilometre delivery rate.
- Admin configures minimum delivery fee.
- Delivery fee is calculated automatically.

## 9. Weather-Based Delivery Estimate

Weather integration is included in V1.

Business rules:

- Rain: 50-minute estimate.
- No rain: 30-minute estimate.
- Weather API unavailable: use 30-minute default and log a warning.
- Weather service failure must never stop order processing.

Use a dedicated weather API rather than Tavily.

## 10. Live Order Tracking

- Customers receive automatic updates from recorded system events and authorized staff actions, including changes in advance-cash eligibility.
- No manual page refresh should be necessary.
- WebSockets provide live status updates.
- Updates must be persisted in the database.
- Reconnecting customers must receive the latest order status.

## 11. Menu Management

- Admin creates and edits food items.
- Admin manages prices and descriptions.
- Admin manages customization options.
- Admin configures additional customization prices.
- Admin can mark items Available or Unavailable.
- Unavailable items remain visible but cannot be ordered.
- Soft delete removes items from the customer menu while preserving historical records.

## 12. Customer Reviews

- Only customers with completed orders can submit reviews.
- Admin can hide or remove inappropriate reviews.
- Audit history must be preserved.

## 13. Customer Support

- Customers can submit support tickets.
- Admin can view and manage tickets.
- Admin can reply to customers.
- Ticket status can be updated.
- Customers can view their ticket status.

## 14. Notifications

V1 uses the in-app inbox for customer events and administrator broadcasts. Order and payment notifications reflect committed changes. Read and unread state belongs to the receiving account. Email, WhatsApp and SMS are outside the approved V1 notification scope.

## 15. Tax Management

- Admin configures the tax percentage.
- Tax is calculated automatically during checkout.
- Tax appears separately in the order summary.
- Historical orders retain their original tax calculation.

## 16. Analytics and Reports

Admin dashboard provides:
- Total orders.
- Order status statistics.
- Total revenue.
- Best-selling items.
- Sales trends.
- Ingredient consumption.
- Inventory status.
- Payment reports.

Revenue rule:
Only successfully delivered or picked-up orders count as revenue.

Reports can be exported to:
- PDF
- Excel

## 17. Database Backup

- Automatic daily database backups.
- Admin-controlled restoration.
- Backup and restore operations must be secure.
- Backup failure must be logged and reported.
- Validate recovery using a dedicated empty database, archive integrity checks and restored data checks. The deployment operator verifies the daily job, failure alerts and the configured retention policy before release.

## 18. Security Requirements

- Secure password hashing using Argon2.
- JWT-based authentication.
- Role-based access control.
- Protected admin and staff endpoints.
- Input validation.
- Safe SQL queries.
- Environment variables for secrets.
- No secrets in source code or logs.
- Rate limiting on sensitive endpoints.
- Audit logs for important administrative actions.
- Set security response headers on the API and storefront. Authentication and bearer-authenticated API responses must use `Cache-Control: no-store`.

## 19. Original Python Project Concepts to Preserve

The original learning project includes these concepts:

1. Database management and sessions.
2. Decorators: command, async timer and retry.
3. Registration and authentication.
4. Menu and order management.
5. Payment and weather services.
6. Async kitchen processing with a database-backed FIFO queue, transaction locking for the shared stove limit, and staff-confirmed transitions.
7. Sales reports and JSON output.

These concepts should be demonstrated through the web architecture wherever appropriate.

The original CLI interface will not be built. FastAPI routes and Next.js pages will replace CLI commands.

## 20. Acceptance Criteria

V1 is not complete until:

- Customer registration and login work.
- Food ordering and customization work.
- Insufficient inventory blocks confirmation.
- Correct ingredients are deducted.
- Cancellation restoration follows the agreed rules.
- Kitchen never exceeds two simultaneous preparing orders.
- Pending advance cash blocks preparation. Other cash methods remain eligible under FIFO rules.
- Cooking, dispatch, handoff and cash receipt are staff-confirmed, audited, and reflected in customer updates.
- FIFO is respected.
- Cash verification works.
- Reconciliation preserves the original receipt and staff audit history across retries.
- Delivery calculations work.
- Weather fallback works.
- Live tracking works.
- Admin and staff permissions are enforced.
- Reports and exports are correct.
- Daily backups are verified.
- Security and integration tests pass.
- Customer and admin workflows are manually tested.

## 21. V1 completion and bonus requirements

V1 includes the requirements above and the December 28 completion brief. The referenced PDF is absent from this checkout. The brief supplies the traceable bonus requirements.

- Persist rotating JWT refresh sessions and revoke them on logout or reuse. Lock a known account after five consecutive failed logins for a configurable 60 seconds by default. Where cookies are configured, use HttpOnly, Secure, SameSite and exact Origin checks.
- Expose authenticated SSE snapshots and heartbeats alongside WebSockets. Both read committed order state, recheck authorization and recover the latest snapshot after reconnect.
- Preserve cash and staff-controlled fulfillment. Keep payment states separate and provide opt-in sandbox payment attempts, failure, retry and audit history. A live gateway requires actual integration and credentials.
- Support bounded and validated Cloudinary image uploads for authorized catalog managers. Keep delivery and weather opt-in with provider timeouts and pickup fallback.
- Expose read-only MCP tools for menu, availability, owned order status and authorized sales data. Enforce authentication and authorization at the tool boundary.
- Provide production containers, PostgreSQL development orchestration, durable scheduled backups and audited recovery into a dedicated empty database. Validate Vercel frontend/API services, Neon migrations and actual hosted smoke tests before announcing release.

## 22. Development Workflow

Follow this sequence:

**Spec → Review → Design → Review → Tasks → Build → Validate**

Rules:
- Review the specification against the completion brief and approved operational decisions before coding.
- One task at a time.
- Review existing documentation before implementation.
- Update documentation when requirements change.
- Write tests for business rules.
- Validate each task before moving forward.
- Do not modify or remove tests simply to make them pass.

## 23. Final Delivery

Deliver:
- Complete Next.js frontend.
- Complete Python/FastAPI backend.
- PostgreSQL database.
- Admin and staff dashboards.
- Customer ordering application.
- Automated test suite.
- README with setup instructions.
- Environment configuration example.
- Deployment instructions.
- GitHub repository.
- Customer and admin workflows are manually tested.

## 24. Final completion pass (2026-12-28)

Audited against the master completion prompt. Core and bonus code paths required by the prompt are present in the repository (auth/lockout/refresh rotation, RBAC, menu/cart/orders, cash+sandbox payment flows, delivery/weather feature flags, kitchen FIFO/capacity, SSE/WebSocket tracking, admin/staff dashboards, MCP read-only tools, Docker/compose, Vercel config, migrations, tests). Local evidence from this pass: backend pytest 93 passed/7 skipped; frontend lint, TypeScript, tests (5 passed), and production build passed. Not claimed as deployed/hosted-verified from this session due missing Vercel/Neon/provider access; deployment/runtime verification remains an external gate.
