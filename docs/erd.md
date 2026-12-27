# Parto Guard (پرتو گشت) — Multi-Tenant Entity Relationship Diagram

```mermaid
erDiagram
    TENANTS ||--o{ USERS : owns
    TENANTS ||--o{ API_KEYS : issues
    TENANTS ||--o{ SITES : manages
    TENANTS ||--o{ SUBSCRIPTIONS : subscribes
    TENANTS ||--o{ WEBHOOKS : configures
    TENANTS ||--o{ FEATURE_FLAGS : overrides
    TENANTS ||--o{ AUDIT_LOGS : records

    SITES ||--o{ FLOOR_PLANS : contains
    SITES ||--o{ CHECKPOINTS : hosts
    SITES ||--o{ ROUTES : defines
    SITES ||--o{ SHIFTS : schedules

    FLOOR_PLANS ||--o{ CHECKPOINTS : pins_indoor

    ROUTES ||--o{ ROUTE_CHECKPOINTS : sequences
    CHECKPOINTS ||--o{ ROUTE_CHECKPOINTS : appears_in
    ROUTES ||--o{ SHIFTS : assigned_to

    USERS ||--o{ SHIFTS : guards
    USERS ||--o{ PATROL_LOGS : scans
    USERS ||--o{ INCIDENTS : reports

    SHIFTS ||--o{ PATROL_LOGS : logs
    CHECKPOINTS ||--o{ PATROL_LOGS : verified_at
    SHIFTS ||--o{ INCIDENTS : occurs_during

    SUBSCRIPTIONS ||--o{ BILLING_TRANSACTIONS : verified_by
    WEBHOOKS ||--o{ WEBHOOK_DELIVERIES : dispatches
```

## Table Isolation & Spatial Index Matrix

| Table | `tenant_id` | RLS Mode | PostGIS GIST | Key Anti-Fraud / SaaS Constraints |
| :--- | :--- | :--- | :--- | :--- |
| `tenants` | Root (`id`) | Self / SuperAdmin | — | Unique `slug`, encrypted per-tenant `qr_signing_key_enc` |
| `users` | Nullable (`SUPER_ADMIN` only) | Tenant / SuperAdmin | — | CHECK enforcing `SUPER_ADMIN` ↔ `tenant_id IS NULL` |
| `api_keys` | Required | Strict Tenant | — | SHA-256 `key_hash`, per-key scopes & rate limits |
| `sites` | Required | Strict Tenant | `location` | Unique `(tenant_id, code)` |
| `floor_plans` | Required | Strict Tenant | — | Stores original MIME, pixel dimensions & scale |
| `checkpoints` | Required | Strict Tenant | `location` | Normalized `floor_x/y ∈ [0,1]`, unique `nfc_uid`, `qr_payload_token`, `barcode_value` |
| `routes` | Required | Strict Tenant | — | Supports ordered (`is_ordered=true`) & unordered patrols |
| `route_checkpoints` | Required | Strict Tenant | — | Unique `(route_id, sequence_order)` |
| `shifts` | Required | Strict Tenant | — | Jalali date (`1405/10/06`) + UTC `starts_at`/`ends_at` |
| `patrol_logs` | Required | Strict Tenant | `location` | Unique `(tenant_id, client_event_id)` for idempotent offline batch sync |
| `incidents` | Required | Strict Tenant | `location` | Unique `(tenant_id, client_event_id)`, supports SOS + photos + voice note |
| `subscriptions` | Required | Strict Tenant | — | Plan quotas (`max_guards`, `max_checkpoints`, `max_sites`) + Bazaar/Myket tokens |
| `billing_transactions` | Required | Strict Tenant | — | Unique `(provider, external_order_id)` replay protection |
| `webhooks` | Required | Strict Tenant | — | Subscribed events array + encrypted HMAC secret |
| `webhook_deliveries` | Required | Strict Tenant | — | Retry state machine (`PENDING`, `DELIVERED`, `FAILED`, `DEAD_LETTER`) |
| `feature_flags` | Nullable (Global default) | Global Read / Tenant Override | — | Partial unique index for global flags |
| `audit_logs` | Nullable (Platform events) | Append-only | — | Immutable SELECT + INSERT RLS policy |
