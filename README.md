# Alpona — Hyper-Local F-Commerce & Multi-Outlet Retail Platform (Storefront + Back-Office)

A bilingual (`en` / `bn`), role-scoped fashion commerce SPA tailored for Bangladesh retailers selling via Facebook/WhatsApp/Instagram F-commerce and physical outlets. It runs against the NestJS + PostgreSQL API (`../e-commerce-backend`) in API mode or against a fully seeded local mock in `mock` mode, with zero UI changes between the two.

## Stack & Scripts

React 19 + Vite 8 + TypeScript + Tailwind CSS 4 + lucide-react. Node 20+.

```bash
npm install
npm run dev       # http://localhost:3001
npm run lint      # TypeScript strict check (tsc --noEmit)
npm test          # 14 test files / 58 tests (tsx --test)
npm run build     # Production Vite bundle
```

### Data source (`.env`)

Copy `.env.example` to `.env`:

```env
VITE_DATA_SOURCE="api"                               # "api" | "mock"
VITE_API_BASE_URL="http://localhost:4000/api/v1"     # backend origin + /api/v1 (api mode)
```

- **API mode** routes every storefront/back-office call through `Http*Repository` (`src/services/repositories/http/httpRepositories.ts`); social login and hosted payments redirects require API mode.
- **Mock mode** uses `src/services/mockDb.ts` + `src/services/repositories/mock/mockRepositories.ts` with `localStorage` persistence for demo/offline use.

## Features

- **Storefront & PDP** — 55 seeded Bangladeshi fashion products across 10 categories (Panjabi, Saree, Kurti, Shirt, Fatua, Jamdani, Salwar Kamiz, Shawl, Jute & Craft Bags, Kids Wear) with color-keyed gallery swapping, URL variant deep-links (`?product=…&color=…&size=…`), per-outlet stock visibility, size guide, wishlist, recently viewed, Bangla/English toggle and BDT numeral formatting (`৳1,250` / `৳১,২৫০`).
- **Cart & Checkout** — variant-SKU bag with live stock re-validation, coupons (`EID15`, `DHAKA100`), VAT + delivery-zone fees, pickup vs home delivery, BD Division → District → Upazila address cascade, 15-minute unpaid reservation, idempotent checkout, and multiple payment methods (bKash simulated flow, SSLCommerz hosted checkout when configured, Cash on Delivery).
- **Payment result screens** — after redirect the SPA handles `success` (verifies the one-time `resultToken` via `GET /orders/payment-result`, then shows the green “Order Confirmed” page with order summary, payment method, proforma invoice, next steps, and printable invoice modal; the URL is cleaned), `fail` / `cancel` (dedicated status page, no charge, cart preserved with retry), `pending` (advisory page with Track Order), and invalid/expired tokens (verify-error card with Retry / Track Order / Back to Shop).
- **Order tracking** — public tracking by order number + phone with timeline, courier info, and self-cancel before dispatch (matches backend validation: `+880` accepted).
- **Auth** — email/password, registration, **phone OTP** (via `/auth/otp/send` & `/auth/otp/verify`; in preview/mock mode the demo code `123456` and sample phone are still shown), **Google** and **Facebook** server-side OAuth. Social callbacks are handled once on return: query params (`google_code`, `google_error`, `facebook_code`, `facebook_error`) and Facebook’s `#_=_` fragment are stripped from the URL, and a branded toast (or an inline error alert on `/auth`) is shown.
- **Reviews** — product pages list approved reviews from `repositories.reviews.listApproved(productId)` (customer name, date, star rating, verified-buyer badge, optional photo, official store reply). Signed-in customers submit a review (rating, comment, optional photo compressed client-side to a small JPEG data URL); one review per product per customer (`409` shows an inline error). Product JSON-LD `reviewCount` uses the live approved review count.
- **Returns & Exchanges** — customers can request a return or exchange from any delivered order in the account panel (`repositories.returns.create`), see their requests with status + store notes, and cannot open a second active request for the same order. Back Office → **Returns & Exchanges** lists outlet-scoped requests with filters, next-step status dropdown driven by the shared transition map (`src/features/returns/returnWorkflow.ts`), admin notes, and save via `repositories.returns.updateStatus`.
- **Newsletter** — the footer subscribe form calls `repositories.newsletter.subscribe(email)` with saving / saved / already-subscribed / invalid / error states; Back Office → **Marketing** lists subscribers (`repositories.newsletter.listAdmin`) and lets staff remove them.
- **Loyalty** — the account panel reads the customer's points balance and ledger from `GET /loyalty/me` via `repositories.customers.getLoyalty`, showing tier progress derived by `deriveLoyaltyTier` and recent `ORDER_PAID` / `ORDER_REFUNDED` entries. Points are awarded and reversed server-side; the mock repositories mirror the same ledger behavior for mock mode.
- **Role-based back-office** (`BackOfficeShell`) — outlet-scoped dashboards, orders, returns & exchanges, catalog, inventory & transfers, courier/COD reconciliation, refunds, customers CRM, contact-message inbox, marketing (coupons, campaigns, review moderation + seller replies, newsletter subscribers) / CMS, staff & settings, audit log, and CSV reports. Staff and customers authenticate with real RBAC tokens in API mode.
- **Social Inbox** (`/backoffice/social`) — see the section below.
- **Design system** — shared tokens (`ink #242424`, `wine #7C1F1A`, `ivory`, gold, semantic success/warning/error/info), reusable `btn`/`field-*`/card primitives, accessible focus states, and full `en`/`bn` copy in `src/locales/en.json` & `bn.json`.

## Social Inbox (Back-Office)

`src/features/backoffice/BackOfficeSocialInbox.tsx` is a single queue for Facebook comments, Messenger, Instagram comments/DMs, WhatsApp and manually logged YouTube/TikTok/Google Business enquiries. It works through `repositories.socialInbox` in both API and mock modes.

- **Integration status** — the banner reads `GET /social-inbox/status` and shows which Meta channels are connected, which env keys are still missing per channel/webhook, and the connected-account metadata (never tokens). Adding the `META_*` / `WHATSAPP_*` keys to `../e-commerce-backend/.env` and syncing accounts is all that is needed; the UI updates without code changes.
- **Channels & filters** — channel tabs, status pills (New / In progress / Resolved), assignee filter (All / Me / Unassigned / staff), a **Needs reply** toggle (conversations whose latest customer message is newer than the last staff reply, shown with a badge in the queue and thread header) and debounced search; counts come from the API summary. The back-office navigation shows a live **Needs reply** badge on **Social Inbox** (localized digits) that refreshes on `social:updated` and after replies or order notes.
- **Thread** — channel badges, source + post link, message bubbles with outbound delivery state (`SENT`, `LOGGED`, `FAILED` + Graph error), status/assignee updates, and live refresh via the `social:updated` realtime event. Failed outbound replies show a **Retry send** button that re-sends the same message through the Graph API (`POST /social-inbox/:id/messages/:messageId/retry`) and updates the bubble to `SENT` on success.
- **Replies** — when a thread came from a connected Meta webhook and its channel is configured, replies are sent through the Graph API (`POST /social-inbox/:id/reply`). Otherwise (manual enquiries, channels without a send API, or when Meta keys are not configured yet) the composer records the reply as `LOGGED` and offers copy-to-clipboard so staff can paste it into the platform. A checkbox lets staff force log-only on a connected thread.
- **Reply templates** — reusable canned replies (`social_canned_replies`, seeded with delivery, size and payment examples) can be inserted into the composer from the template picker, and created, edited or deleted from the **Manage templates** dialog (`GET/POST /social-inbox/templates`, `PATCH/DELETE /social-inbox/templates/:id`). Templates support `{{customerName}}`, `{{agentName}}` and `{{storeName}}` placeholders (insertable as chips, with a live preview in the dialog); inserting a template resolves them against the active conversation and signed-in staff member, falling back to safe defaults for unknown or empty values. Changes broadcast `social:updated` so other staff see them live.
- **Internal notes** — staff-only notes stored per conversation (`POST /social-inbox/:id/notes`).
- **Product lookup & social orders** — searches published products (`GET /social-inbox/products`), shows price, sizes/colours, per-variant stock at the active outlet and all outlets, and a localized suggested reply; "Use as reply" drafts it into the composer and "Create social order" opens the staff-reviewed POS order modal prefilled with the customer, channel, notes and an in-stock variant. The order is still reviewed and confirmed by staff. After the order and invoice are created, an internal note with the order number, item count and total is appended to the originating conversation timeline and the inbox refreshes.
- **Logging enquiries** — "Log enquiry" creates a manual conversation (`POST /social-inbox`) for walk-in/phone/DM leads when the platform link is not connected.
- **RBAC** — read/reply/notes/status use `contact:read` / `contact:update`; assignment uses `contact:assign` (Manager + Admin); account sync (`POST /social-inbox/accounts/sync`) uses admin-only `social:manage`. Sales sees threads read/write but no assignee picker and no sync; customers get the 403 view.

## Social Login & Payment Redirect Behavior (API mode)

- **Google** — `/auth` “Continue with Google” navigates to `${VITE_API_BASE_URL}/auth/google/start`. Backend redirects to the SPA with `?google_code=…` (or `?google_error=…`). The SPA calls `POST /auth/google/exchange { code }`, stores the session, cleans the URL, and shows a success toast (“Signed in with Google — Welcome, {name}”).
- **Facebook** — same flow via `/auth/facebook/start` → `?facebook_code=…` / `?facebook_error=…` → `POST /auth/facebook/exchange`. The `#_=_` fragment Facebook appends is removed; a session restored on `/` also gets the welcome toast once.
- **Errors** — provider errors map to friendly inline messages at the top of the auth card (e.g. `access_denied` → “Sign-in cancelled”, `email_not_verified`, `staff_account_blocked`, `email_missing`, generic failure) with no error toast.
- **Payment redirects** — the backend redirects to `${FRONTEND_URL}/checkout?payment=success&resultToken=…` (or `payment=fail|cancel|pending`). Success verifies the token with the order repository; fail/cancel/pending render dedicated status views from `gwResult` state and clean the query string. See `src/features/checkout/CheckoutView.tsx`.

## Demo Credentials

### API mode (canonical seed from `../e-commerce-backend`)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@alpona.com` | `Admin@1234` |
| Manager | `manager@alpona.com` | `Manager@1234` |
| Sales | `sales@alpona.com` | `Sales@1234` |
| Customer | `rahim@example.com` | `Customer@1234` |
| Customer (phone OTP) | `01712345678` (`+8801712345678` accepted) | code from `/auth/otp/send` (`devOtp`, non-production) |

### Mock mode (`VITE_DATA_SOURCE=mock`, password `password123`)

| Role | Email | Outlet scope |
|---|---|---|
| Admin | `admin@alpona.bd` | All outlets (`out-dhn`, `out-utr`, `out-ctg`) |
| Manager | `manager.dhaka@alpona.bd` | Dhaka (`out-dhn`, `out-utr`) |
| Manager | `manager.ctg@alpona.bd` | Chattogram (`out-ctg`) |
| Sales | `sales.dhn1@alpona.bd` | Dhanmondi Flagship (`out-dhn`) |
| Sales | `sales.utr1@alpona.bd` | Uttara Sector 11 (`out-utr`) |
| Customer | `customer1@example.bd` | Own orders & profile |

Mock OTP preview uses code `123456` and sample phone `01700000001`.

## Project Structure

```
src/
  app/                 App shell state, routing, i18n, auth context
  features/
    auth-rbac/         AuthView, authHelpers (+ tests), permissions, CustomerAccountPanel
    catalog/           Shop grid, product detail, filters, variant logic (+ tests)
    cart/              Cart context, cart math, shipping progress
    checkout/          CheckoutView, payment simulator, tracking, invoice modal
    payments/          Payment state machine (+ tests)
    backoffice/        Back-office shell, analytics, reports, CRM, inbox, returns view, etc.
    returns/           Return/exchange status labels + transition mirror (+ tests)
    cms/               CMS pages/FAQ/policy views
  services/
    repositories/      interfaces.ts, http/ and mock/ implementations
    mockDb.ts          Seeded mock database (mock mode)
  shared/
    ui/                Primitives, ToastProvider, modals
    types/domain.ts    Domain enums & types
    utils/             Money, formatting (+ tests)
  locales/             en.json, bn.json
docs/                  Architecture, API contract, RBAC matrix, data model, payment flow
```

## Testing

- `npm test` runs 58 tests across 14 files: money formatting, auth/OAuth helpers (`authHelpers.test.ts`), RBAC permissions, payment state machine, mock repositories (including the Social Inbox repository: status, filters, needs-reply flag, manual/Meta replies, failed-message retry, canned template CRUD, notes, assignment scope and product lookup), variant logic, wishlist helpers, cart math, shipping progress, back-office analytics, Social Inbox template placeholder resolution (`socialTemplateVariables.test.ts`), reports/F-commerce helpers, return/exchange workflow transitions (`returnWorkflow.test.ts`), and mock marketing/customer repositories (`marketingMockRepositories.test.ts`: reviews, returns/exchanges, newsletter, loyalty accrual/reversal).
- `npx tsc --noEmit` is part of CI-quality checks (`npm run lint`).
- End-to-end browser verification was done against the live API (social login callbacks, payment success/fail/cancel/pending views, invoice modal, mobile 390px layout). Backend e2e lives in `../e-commerce-backend`.

## Related Docs

- `docs/architecture.md` — feature-sliced architecture, repository boundary, handoff checklist
- `docs/api-contract.yaml` — OpenAPI 3.1 describing the backend endpoints
- `docs/rbac-matrix.md`, `docs/data-model.md`, `docs/payment-flow.md`, `docs/research.md`
- Backend setup, env vars, OAuth/payment configuration, and API tests: `../e-commerce-backend/README.md`
