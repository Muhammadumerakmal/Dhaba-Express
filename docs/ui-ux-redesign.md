# Dhaba Express V1 UI/UX Redesign

**Status:** Implemented locally; frontend checks pass. Live-site and interactive browser acceptance remain unverified.

## Storefront refinement — 29 December 2026

The menu now offers category shortcuts alongside the existing category selector, an explicit filter reset and clearer starting-price labels. The featured menu has additional context and the hero photo has a corrected description. Bag and checkout show order progress; the bag links dishes to their details and waits for account loading before showing sign-in actions. Shared screens show offline status, handle failed dish images and use refreshed empty states. Frontend lint, TypeScript, five unit tests and the production build passed; responsive browser and live-site acceptance remain unverified.

## Audit scope and route inventory

The App Router contains 16 page modules and a custom not-found page (17 built route entries). All existing routes received the shared design system or the shared customer, kitchen, or admin presentation:

| Route | UI coverage |
|---|---|
| `/` | Storefront hero, API-backed menu, search, category filters, customization, featured available dishes, restaurant introduction, published reviews, cart dock |
| `/login` | Shared branded authentication shell, field validation and request feedback |
| `/register` | Shared branded authentication shell and existing registration fields/validation |
| `/cart` | Item details, portions and extras, quantity/removal controls, totals, checkout path and empty state |
| `/checkout` | Pickup/delivery capability gating, cash methods, server quote review, submit and error/loading states |
| `/tracking/[orderId]` | Persisted order timeline, payment and item summary, reconnect/retry information |
| `/orders` | Customer history, order details and existing review/cancel/edit affordances |
| `/profile` | Existing profile information and role-aware links |
| `/reviews` | Public reviews and existing customer review workflow |
| `/support` | Customer support ticket workflow and status presentation |
| `/notifications` | Account inbox, unread state and mark-read actions |
| `/admin` | API-backed operational overview and metrics |
| `/admin/orders` | Admin order/payment actions, status filters and order cards |
| `/admin/manage` | Responsive management navigation for existing admin panels |
| `/kitchen` | FIFO waiting queue, active stove slots and authorized staff actions |
| `/kitchen/cash` | Cash verification and reconciliation workflows |
| `not-found` | Branded missing-page state |

Existing catalog and operations panels under `frontend/src/app/admin/manage/` were included in the shared styles. No existing API route or business rule was changed for this UI work.

## Design system

The shared CSS tokens use deep forest green `#173D32`, warm cream `#F8F5EE`, terracotta `#C96C45`, charcoal `#202823`, secondary text `#777C75`, white surfaces, warm borders, shared spacing/radius/shadow rules, and semantic status colors. Responsive breakpoints cover narrow phones through desktop. Focus rings, reduced-motion handling, semantic status labels, labelled controls, loading feedback, empty states and retry/error states are included where the underlying page has those states.

Shared presentation components include `AppIcon`, `DishVisual`, `Stars`, `StatusBadge`, `PageHeader`, `LoadingBlock`, `EmptyState`, `Alert`, `Notice`, `Skeleton`, `SiteHeader`, `SiteFooter` and `AuthShell`. Existing form and admin-panel APIs remain in place.

## Data and visual asset limits

Menu and review content remains API-backed. No production menu products or customer reviews were hardcoded. The current public `Food` API type has no image URL field, so dish cards use a neutral CSS dish illustration rather than assigning unrelated photography to individual products. The locally stored hero image is used only as restaurant hero art. A product-image experience needs approved product image data and a backend contract or supplied licensed assets.

The public review response supplies rating, comment and date but no customer identity, so review cards do not invent names. The public menu API does not expose popularity ranking; the homepage labels its first available API menu entries as **Featured from the menu**, not best sellers. No verified phone number or street address is configured, so the footer does not invent contact details. Profile editing and reorder controls were not added where existing APIs do not support them.

## Validation evidence

Executed from `frontend/` after the redesign and final palette update:

- `npm.cmd test` — 5 passed, 0 failed, 0 skipped.
- `npm.cmd run lint` — passed.
- `npx.cmd tsc --noEmit` — passed.
- `npm.cmd run build` — passed; Next.js generated all 17 route entries.

The production build optimizes the local hero image through `next/image`; the hero uses priority loading and responsive `sizes`. No bundle or browser performance benchmark was run.

## Acceptance limits and remaining work

- Live website inspection at `https://dhaba-express.vercel.app/` was unavailable from this environment; the URL could not be opened by the web tool. This does not identify whether deployed menu/review loading problems originate in frontend configuration or backend/API connectivity.
- No browser automation tool was available. Desktop, tablet and mobile layouts have responsive source rules, but visual journeys at physical viewport sizes, keyboard-only acceptance and browser-console checks were not executed.
- Accessibility semantics and focus/reduced-motion styles were reviewed in source, but a complete WCAG contrast audit or assistive-technology run was not performed.
- API connectivity against the deployed environment and full customer/staff/admin journeys remain unverified.

These limits must be closed with the live API and browser acceptance process before claiming full production UI acceptance.
