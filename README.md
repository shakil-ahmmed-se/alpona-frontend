# Alpona — Hyper-Local F-Commerce & Multi-Outlet Retail Platform (Storefront + Back-Office)

A bilingual (`en` / `bn`), role-scoped fashion commerce SPA tailored for Bangladesh retailers selling via Facebook/WhatsApp/Instagram F-commerce and physical outlets. It runs against the NestJS + PostgreSQL API (`../e-commerce-backend`) in API mode or against a fully seeded local mock in `mock` mode, with zero UI changes between the two.

## Stack & Scripts

React 19 + Vite 8 + TypeScript + Tailwind CSS 4 + lucide-react. Node 20+.

```bash
npm install
npm run dev       # http://localhost:3001
npm run lint      # TypeScript strict check (tsc --noEmit)
npm test          # 11 suites / 39 unit & repository tests (tsx --test)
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
- **Role-based back-office** (`BackOfficeShell`) — outlet-scoped dashboards, orders, catalog, inventory & transfers, courier/COD reconciliation, refunds, customers CRM, contact-message inbox, marketing/CMS, staff & settings, audit log, and CSV reports. Staff and customers authenticate with real RBAC tokens in API mode.
- **Design system** — shared tokens (`ink #242424`, `wine #7C1F1A`, `ivory`, gold, semantic success/warning/error/info), reusable `btn`/`field-*`/card primitives, accessible focus states, and full `en`/`bn` copy in `src/locales/en.json` & `bn.json`.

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
    backoffice/        Back-office shell, analytics, reports, CRM, inbox, etc.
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

- `npm test` runs 39 tests across 11 files: money formatting, auth/OAuth helpers (`authHelpers.test.ts`), RBAC permissions, payment state machine, mock repositories, variant logic, wishlist helpers, cart math, shipping progress, back-office analytics, and reports/F-commerce helpers.
- `npx tsc --noEmit` is part of CI-quality checks (`npm run lint`).
- End-to-end browser verification was done against the live API (social login callbacks, payment success/fail/cancel/pending views, invoice modal, mobile 390px layout). Backend e2e lives in `../e-commerce-backend`.

## Related Docs

- `docs/architecture.md` — feature-sliced architecture, repository boundary, handoff checklist
- `docs/api-contract.yaml` — OpenAPI 3.1 describing the backend endpoints
- `docs/rbac-matrix.md`, `docs/data-model.md`, `docs/payment-flow.md`, `docs/research.md`
- Backend setup, env vars, OAuth/payment configuration, and API tests: `../e-commerce-backend/README.md`
