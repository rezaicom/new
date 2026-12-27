# Parto Guard (پرتو گشت) — System Architecture

## 1. High-Level Topology

```mermaid
flowchart TD
    subgraph Clients["Client Surfaces"]
        PWA["Guard & Admin PWA\n(React + Vite + RTL Vazirmatn + IndexedDB)"]
        AND_BZ["Android App — Cafe Bazaar Flavor\n(Capacitor + NFC + Poolakey SDK)"]
        AND_MK["Android App — Myket Flavor\n(Capacitor + NFC + Myket IAB SDK)"]
        EXT["External ERP / HR / SIEM\n(REST API Key + Webhooks)"]
    end

    NGINX["Nginx Reverse Proxy\n(TLS / Routing / Static Media)"]

    subgraph Backend["NestJS Modular Monolith (/backend)"]
        AUTH["Auth & RBAC Guard\n(JWT + API Keys)"]
        TENANT["TenantContext Middleware\n(AsyncLocalStorage)"]
        CORE["Domain Modules\n(Sites, FloorPlans, Checkpoints, Routes, Shifts, Incidents)"]
        FRAUD["Anti-Fraud Verification Engine\n(HMAC QR, Haversine/PostGIS, Mock GPS, Time-Sync)"]
        LABEL["PDF Label Generator\n(A4 Grid & Thermal 50x30/80mm)"]
        LIC["LicenseService & Billing\n(Bazaar / Myket Receipt Verifier)"]
        HOOK["Webhook Dispatcher\n(BullMQ Worker + HMAC Signatures)"]
    end

    PG["PostgreSQL 16 + PostGIS\n(Shared DB + Forced RLS Policies)"]
    RD["Redis 7\n(Cache, Rate Limit, BullMQ Queues)"]

    PWA --> NGINX
    AND_BZ --> NGINX
    AND_MK --> NGINX
    EXT --> NGINX
    NGINX --> AUTH
    AUTH --> TENANT
    TENANT --> CORE
    TENANT --> FRAUD
    TENANT --> LABEL
    TENANT --> LIC
    CORE --> PG
    FRAUD --> PG
    FRAUD --> HOOK
    HOOK --> RD
    LIC --> PG
    HOOK -. "Signed HTTP POST" .-> EXT
```

---

## 2. Defense-in-Depth Multi-Tenant Isolation

Every organization (`Tenant`) shares the PostgreSQL cluster safely through **two independent isolation layers**:

1. **Application Layer (`TenantContext` + `TenantGuard`)**:
   - Every authenticated JWT or API Key resolves an immutable `tenantId` and `role` stored in Node.js `AsyncLocalStorage`.
   - Guards forbid cross-tenant IDs and check `LicenseService` quotas before creating new Guards, Sites, or Checkpoints.
2. **Database Layer (PostgreSQL Row-Level Security)**:
   - The backend connects using the restricted role `parto_app` (`NOSUPERUSER NOBYPASSRLS`).
   - Every tenant-scoped transaction runs `SELECT set_config('app.current_tenant_id', $tenantId, true)` (transaction-local `SET LOCAL`).
   - Even if an application query accidentally omits a `WHERE tenant_id = ...` filter, PostgreSQL **FORCE ROW LEVEL SECURITY** prevents reading or writing another tenant's rows.

---

## 3. Anti-Fraud Patrol Verification Engine

```mermaid
sequenceDiagram
    participant Guard as Guard PWA / Android
    participant Bridge as PartoNativeBridge (Kotlin)
    participant IDB as IndexedDB Queue
    participant API as Backend Anti-Fraud Engine
    participant WH as Webhook Queue (Redis)

    Guard->>Bridge: Read NFC Tag / Scan QR + Get GPS + Check Mock Location + UptimeMs
    Bridge-->>Guard: { tagPayload, lat, lng, isMockLocation, elapsedRealtimeMs }
    Guard->>Guard: Capture Live Camera Photo + Watermark Canvas
    Guard->>IDB: Enqueue scan with UUID clientEventId

    alt Online or Reconnected
        IDB->>API: POST /api/v1/patrols/sync-batch (deviceCurrentUptimeMs, scans[])
        API->>API: 1. Idempotency check (tenant_id, client_event_id)
        API->>API: 2. Verify HMAC-SHA256 QR token / NFC UID
        API->>API: 3. Compute Haversine/PostGIS distance <= geofenceRadiusMeters
        API->>API: 4. Reject/Flag if isMockLocationDetected == true
        API->>API: 5. Reconstruct true scan time via monotonic uptime delta
        API-->>IDB: Per-scan status (VERIFIED / FLAGGED / REJECTED)
        API->>WH: Enqueue checkpoint.scanned (+ fraud.detected if flagged)
    end
```

### Server-Side Time Sync Formula (Preventing Phone Clock Manipulation)
When a guard scans a checkpoint offline, Android's `SystemClock.elapsedRealtime()` (`deviceUptimeMs`) increases monotonically regardless of manual clock changes.
When the batch arrives at `serverReceivedAt` with `deviceCurrentUptimeMs`:

$$\text{elapsedSinceScanMs} = \text{deviceCurrentUptimeMs} - \text{scan.deviceUptimeMs}$$

$$\text{reconstructedScanAt} = \text{serverReceivedAt} - \text{elapsedSinceScanMs}$$

$$\text{clockSkewSeconds} = \left| \text{reconstructedScanAt} - \text{scan.deviceScannedAt} \right|$$

If `clockSkewSeconds > maxAllowedClockSkewSeconds` (default 120s) or `elapsedSinceScanMs < 0` (device rebooted / tampered uptime), the engine attaches the `CLOCK_TAMPERING_SUSPECTED` fraud flag!

---

## 4. Dual Outdoor & Indoor Mapping

- **Outdoor Checkpoints**: Stored with WGS-84 `(latitude, longitude)` and auto-maintained PostGIS `geography(Point, 4326)` with `GIST` index. Rendered on **Leaflet + OpenStreetMap** with geofence circle overlays and timestamped patrol polylines.
- **Indoor Floor Plans**: Admins upload factory/warehouse/building layouts (PNG, JPG, SVG, or PDF rasterized to PNG). Checkpoints store normalized relative coordinates `(floorX, floorY) ∈ [0.0, 1.0]`, keeping pin positions pixel-independent across desktop monitors and mobile screens.
