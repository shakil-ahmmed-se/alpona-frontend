# Alpona — Hyper-Local F-Commerce & Multi-Outlet Retail Platform

A bilingual (`en` / `bn`), role-scoped fashion commerce platform tailored for Bangladesh retailers selling via Facebook/WhatsApp/Instagram F-commerce and physical retail outlets (Dhaka & Chattogram).

## Status: Phases 1–7 Complete

- **Storefront & PDP**: 42 seeded Bangladeshi fashion products across Men, Women, and Kids with color-keyed image gallery swapping, URL variant deep-links (`?product=...&color=...&size=...`), live per-outlet stock visibility, size guide, wishlist, recently viewed shelf, and bilingual (`en` / `bn`) BDT numeral formatting (`৳1,250` / `৳১,২৫০`).
- **Cart, Checkout & Simulated Payments**: Variant-SKU bag with stock re-validation, coupon evaluation (`EID15`, `DHAKA100`), VAT + delivery zone fees, BD Division → District → Upazila cascading address form, 15-minute stock reservation TTL, idempotent checkout, bKash/SSLCommerz gateway simulation (success, insufficient balance, wrong PIN, timeout, cancel) with retry / COD fallback, A4 & 80mm thermal invoice templates, and live Order Tracking.
- **Role-Based Multi-Outlet Back-Office**: Declarative `resource:action` RBAC (`useCan()` + service-layer `assertCan()` + `scopeByOutlets()`), 14-day revenue & channel analytics, Social/POS quick-order entry, outlet inventory adjustment + ledger, inter-outlet stock transfer state machine (`requested -> in_transit -> received`), Catalog CRUD + F-commerce WhatsApp/Messenger quote generator, Courier dispatch (`Pathao`, `Steadfast`, `REDX`) & COD reconciliation, role-capped refunds (`CN-...`), Customers CRM & COD risk blocklist, UTF-8 BOM CSV reports, Admin settings & staff management, and an immutable Audit Log.

## Running Locally

```bash
npm install
npm run dev       # http://localhost:3000
npm run lint      # TypeScript strict check (tsc --noEmit)
npm test          # Run all 8 unit & repository test suites (26 tests)
npm run build     # Production Vite bundle
```

## Demo Credentials (`password123`)

| Role | Email | Outlet Scope |
|---|---|---|
| **Admin** | `admin@alpona.bd` | All Outlets (`out-dhn`, `out-utr`, `out-ctg`) |
| **Manager** | `manager.dhaka@alpona.bd` | Dhaka (`out-dhn`, `out-utr`) |
| **Manager** | `manager.ctg@alpona.bd` | Chattogram (`out-ctg`) |
| **Sales** | `sales.dhn1@alpona.bd` | Dhanmondi Flagship (`out-dhn`) |
| **Sales** | `sales.utr1@alpona.bd` | Uttara Sector 11 (`out-utr`) |
| **Customer** | `customer1@example.bd` | Own orders & profile |

## Architecture & NestJS Migration Docs

- `docs/research.md` — Platform & Bangladesh payment/courier API benchmarks (bKash Tokenized Checkout, SSLCommerz v4, Pathao/Steadfast/REDX).
- `docs/architecture.md` — Feature-sliced architecture, repository boundary (`VITE_DATA_SOURCE=mock|api`), and NestJS + PostgreSQL handoff checklist.
- `docs/rbac-matrix.md` — Declarative `resource:action` RBAC matrix, outlet scoping rules, and discount/refund ceilings.
- `docs/data-model.md` — Mermaid ER diagram across 24 normalized tables + PostgreSQL DDL.
- `docs/payment-flow.md` — `PaymentProvider` contract, order/attempt state machines, and atomic/idempotent stock reservation engine.
- `docs/api-contract.yaml` — OpenAPI 3.1.0 REST specification matching `src/services/repositories/http/httpRepositories.ts`.

## Swapping Mock Data for NestJS + PostgreSQL (`VITE_DATA_SOURCE=api`)

UI components strictly consume repository interfaces from `src/services/repositories/interfaces.ts` via `src/services/repositories/index.ts`. Set `VITE_DATA_SOURCE=api` and `VITE_API_BASE_URL=https://api.yourdomain.com/v1` to route all storefront and back-office calls through `Http*Repository` with zero UI changes.
