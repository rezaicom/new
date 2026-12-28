# Parto Guard (پرتو گشت) — Smart Guard Tour & Patrol SaaS System

> **سامانه هوشمند مدیریت گشت و نگهبانی پرتو گشت** — Multi-tenant, Offline-First PWA & Android-wrapped Guard Tour SaaS built with NestJS, PostgreSQL + PostGIS (with Row-Level Security), Redis, React + Tailwind RTL (`Vazirmatn` + Jalali Calendar), and Capacitor Kotlin native bridges for NFC, Mock GPS detection, and Cafe Bazaar / Myket in-app billing.

---

## Repository Structure

```text
.
├── backend/              # NestJS + TypeScript + Prisma + PostGIS + Swagger (/api/docs)
│   ├── prisma/           # Multi-tenant schema, PostGIS + RLS migration, Persian demo seed
│   └── src/
│       ├── common/       # AsyncLocalStorage TenantContext, RBAC Guards, Anti-Fraud Engine utilities
│       ├── database/     # RLS-aware PrismaService
│       └── modules/      # Auth, Sites, FloorPlans, Checkpoints, Labels, Routes, Shifts, Patrols, Incidents, Subscriptions, Webhooks, FeatureFlags
├── frontend-pwa/         # React + Vite + TypeScript + Tailwind RTL (Vazirmatn) + IndexedDB (Dexie) + Service Worker
├── mobile-android/       # Capacitor wrapper + Kotlin NFC/Security/Billing bridge + Bazaar/Myket Gradle flavors
├── docker/               # PostGIS init (RLS app role), Redis config, Nginx dev/prod reverse proxy
├── docs/
│   ├── api/openapi.yaml  # Complete OpenAPI 3.1.0 REST API contract
│   ├── architecture.md   # System architecture, RLS isolation & Anti-Fraud sync specs
│   └── erd.md            # Entity-Relationship Diagram & spatial/isolation matrix
├── docker-compose.yml    # Full local development stack
├── docker-compose.prod.yml
├── Makefile
└── .env.example
```

---

## Quick Start (Docker)

1. **Create environment configuration:**
   ```bash
   cp .env.example .env
   ```
2. **Start PostGIS, Redis, Backend API, Frontend PWA, and Nginx:**
   ```bash
   make up
   # or: docker compose up -d --build
   ```
3. **Run database migrations and seed demo data:**
   ```bash
   make migrate
   make seed
   ```
4. **Access services:**
   - **Frontend PWA (RTL Persian):** `http://localhost` (or `http://localhost:5173`)
   - **Backend REST API:** `http://localhost:4000/api/v1`
   - **Swagger / OpenAPI Docs:** `http://localhost:4000/api/docs`

### Demo Seed Credentials (Development Only)
| Role | Tenant Slug | Email | Password |
| :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | *(omit)* | `superadmin@partoguard.ir` | `SuperAdmin@1405` |
| `ORG_ADMIN` | `pars-industrial-demo` | `admin@pars-demo.ir` | `OrgAdmin@1405` |
| `SUPERVISOR` | `pars-industrial-demo` | `supervisor@pars-demo.ir` | `Supervisor@1405` |
| `GUARD` | `pars-industrial-demo` | `guard@pars-demo.ir` | `Guard@1405` |

---

## Implementation Phases

- [x] **Phase 1 — Repository Scaffolding & Infrastructure:** Monorepo layout, Docker Compose (PostGIS 16, Redis 7, NestJS, React PWA, Nginx), `.env.example`, GitHub Actions CI/CD.
- [x] **Phase 2 — Multi-Tenant Database Schema, RLS & API Contract:** Prisma schema for all 13+ core models, PostgreSQL Row-Level Security migration, PostGIS spatial triggers, seed script, OpenAPI 3.1.0 contract, core NestJS tenant-isolation & anti-fraud utilities, PWA shell, and Android bridge contract.
- [x] **Phase 3 — Backend Business Modules:** Full JWT/API-Key Auth, RBAC + RLS CRUD endpoints, Anti-Fraud idempotent batch sync (`POST /api/v1/patrol-logs/sync`), Persian RTL PDF Label generator (A4 Grid + Thermal 50×30mm / 80mm with Vazirmatn), BullMQ Redis Webhook engine, and Cafe Bazaar / Myket verification endpoints.
- [x] **Phase 4 — Frontend RTL Persian PWA:** Admin Dashboard (KPIs, anti-fraud patrol log modal, Jalali shift/route management), Dual Interactive Maps (Leaflet OSM + Indoor Floor Plan pin editor), Printable QR/Code128 Labels preview & PDF export, Guard Mobile Offline Scanner (QR/NFC + live camera + Dexie IndexedDB + SOS), Profile/API Keys, and About **پرتو سیستم خزر** page.
- [x] **Phase 5 — Android Build Flavors & Native Bridge:** Capacitor offline wrapper, Kotlin `PartoBridgePlugin` (`NfcAdapter.enableReaderMode`, `FusedLocation` + Mock GPS detection, `SystemClock.elapsedRealtime()`), isolated Gradle flavors (`bazaar` Poolakey, `myket` IAB, `direct`), and Persian release guide ([docs/release-stores.md](docs/release-stores.md)).
