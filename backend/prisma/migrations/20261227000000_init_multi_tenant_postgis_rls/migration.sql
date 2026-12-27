-- ==============================================================================
-- Parto Guard (پرتو گشت) — Initial Multi-Tenant PostGIS + RLS Migration
-- ==============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- 2. Enums
CREATE TYPE "TenantStatus" AS ENUM ('TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED');
CREATE TYPE "UserRole" AS ENUM ('SUPER_ADMIN', 'ORG_ADMIN', 'SUPERVISOR', 'GUARD');
CREATE TYPE "CheckpointType" AS ENUM ('OUTDOOR', 'INDOOR', 'HYBRID');
CREATE TYPE "ShiftStatus" AS ENUM ('SCHEDULED', 'ACTIVE', 'COMPLETED', 'MISSED', 'CANCELLED');
CREATE TYPE "ScanMethod" AS ENUM ('QR', 'BARCODE', 'NFC', 'MANUAL_OVERRIDE');
CREATE TYPE "PatrolVerificationStatus" AS ENUM ('VERIFIED', 'FLAGGED', 'REJECTED');
CREATE TYPE "IncidentType" AS ENUM ('SECURITY', 'SAFETY', 'MAINTENANCE', 'SOS_PANIC', 'OTHER');
CREATE TYPE "IncidentSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "IncidentStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');
CREATE TYPE "SubscriptionProvider" AS ENUM ('MANUAL', 'CAFE_BAZAAR', 'MYKET', 'ZARINPAL', 'STRIPE');
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIAL', 'ACTIVE', 'GRACE_PERIOD', 'EXPIRED', 'CANCELLED', 'SUSPENDED');
CREATE TYPE "BillingTransactionStatus" AS ENUM ('PENDING', 'VERIFIED', 'FAILED', 'REFUNDED');
CREATE TYPE "WebhookEvent" AS ENUM ('CHECKPOINT_SCANNED', 'PATROL_MISSED', 'FRAUD_DETECTED', 'INCIDENT_REPORTED', 'SOS_TRIGGERED');
CREATE TYPE "WebhookDeliveryStatus" AS ENUM ('PENDING', 'DELIVERED', 'FAILED', 'DEAD_LETTER');

-- 3. Helper Functions for RLS & PostGIS Geography Sync
CREATE OR REPLACE FUNCTION app_current_tenant_id() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_is_super_admin() RETURNS boolean AS $$
  SELECT COALESCE(NULLIF(current_setting('app.is_super_admin', true), '')::boolean, false);
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION sync_geography_point() RETURNS trigger AS $$
BEGIN
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  ELSE
    NEW.location := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Tables

CREATE TABLE "tenants" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "name" VARCHAR(180) NOT NULL,
  "legal_name" VARCHAR(255),
  "slug" VARCHAR(100) NOT NULL,
  "logo_url" TEXT,
  "status" "TenantStatus" NOT NULL DEFAULT 'TRIAL',
  "default_locale" VARCHAR(10) NOT NULL DEFAULT 'fa',
  "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Tehran',
  "qr_signing_key_enc" TEXT NOT NULL,
  "anti_fraud_policy_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "settings_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");
CREATE INDEX "tenants_status_idx" ON "tenants"("status");

CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID,
  "role" "UserRole" NOT NULL,
  "full_name" VARCHAR(180) NOT NULL,
  "email" VARCHAR(255),
  "phone" VARCHAR(32),
  "employee_code" VARCHAR(64),
  "password_hash" TEXT NOT NULL,
  "avatar_url" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "last_login_at" TIMESTAMPTZ(6),
  "metadata_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "users_role_tenant_check" CHECK (
    ("role" = 'SUPER_ADMIN' AND "tenant_id" IS NULL) OR
    ("role" <> 'SUPER_ADMIN' AND "tenant_id" IS NOT NULL)
  ),
  CONSTRAINT "users_contact_check" CHECK ("email" IS NOT NULL OR "phone" IS NOT NULL)
);
CREATE UNIQUE INDEX "users_tenant_id_email_key" ON "users"("tenant_id", "email");
CREATE UNIQUE INDEX "users_tenant_id_phone_key" ON "users"("tenant_id", "phone");
CREATE UNIQUE INDEX "users_tenant_id_employee_code_key" ON "users"("tenant_id", "employee_code");
CREATE UNIQUE INDEX "users_super_admin_email_unique" ON "users"("email") WHERE "tenant_id" IS NULL AND "email" IS NOT NULL;
CREATE INDEX "users_tenant_id_role_is_active_idx" ON "users"("tenant_id", "role", "is_active");

CREATE TABLE "refresh_tokens" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "user_id" UUID NOT NULL,
  "tenant_id" UUID,
  "token_hash" VARCHAR(128) NOT NULL,
  "device_id" VARCHAR(128),
  "user_agent" TEXT,
  "ip_address" VARCHAR(64),
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "revoked_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");
CREATE INDEX "refresh_tokens_user_id_revoked_at_idx" ON "refresh_tokens"("user_id", "revoked_at");
CREATE INDEX "refresh_tokens_tenant_id_idx" ON "refresh_tokens"("tenant_id");

CREATE TABLE "api_keys" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "created_by_id" UUID,
  "name" VARCHAR(120) NOT NULL,
  "key_prefix" VARCHAR(24) NOT NULL,
  "key_hash" VARCHAR(128) NOT NULL,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "rate_limit_pm" INTEGER NOT NULL DEFAULT 120,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "last_used_at" TIMESTAMPTZ(6),
  "expires_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "api_keys_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "api_keys_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "api_keys_key_hash_key" ON "api_keys"("key_hash");
CREATE INDEX "api_keys_tenant_id_is_active_idx" ON "api_keys"("tenant_id", "is_active");

CREATE TABLE "sites" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "name" VARCHAR(180) NOT NULL,
  "code" VARCHAR(64) NOT NULL,
  "address" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "location" geography(Point, 4326),
  "default_geofence_meter" INTEGER NOT NULL DEFAULT 35,
  "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Tehran',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "metadata_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "sites_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sites_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "sites_tenant_id_code_key" ON "sites"("tenant_id", "code");
CREATE INDEX "sites_tenant_id_is_active_idx" ON "sites"("tenant_id", "is_active");
CREATE INDEX "sites_location_gist_idx" ON "sites" USING GIST ("location");

CREATE TABLE "floor_plans" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "site_id" UUID NOT NULL,
  "name" VARCHAR(180) NOT NULL,
  "building_name" VARCHAR(120),
  "floor_label" VARCHAR(64),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "image_url" TEXT NOT NULL,
  "original_mime_type" VARCHAR(100) NOT NULL,
  "image_width_px" INTEGER NOT NULL,
  "image_height_px" INTEGER NOT NULL,
  "scale_meters_per_pixel" DOUBLE PRECISION,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "floor_plans_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "floor_plans_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "floor_plans_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "floor_plans_tenant_id_site_id_sort_order_idx" ON "floor_plans"("tenant_id", "site_id", "sort_order");

CREATE TABLE "checkpoints" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "site_id" UUID NOT NULL,
  "floor_plan_id" UUID,
  "code" VARCHAR(64) NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "description" TEXT,
  "zone" VARCHAR(120),
  "checkpoint_type" "CheckpointType" NOT NULL DEFAULT 'OUTDOOR',
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "location" geography(Point, 4326),
  "geofence_radius_meters" INTEGER NOT NULL DEFAULT 35,
  "floor_x" DOUBLE PRECISION,
  "floor_y" DOUBLE PRECISION,
  "nfc_uid" VARCHAR(128),
  "qr_payload_token" VARCHAR(255) NOT NULL,
  "barcode_value" VARCHAR(64) NOT NULL,
  "qr_version" INTEGER NOT NULL DEFAULT 1,
  "require_nfc" BOOLEAN NOT NULL DEFAULT false,
  "require_qr_or_barcode" BOOLEAN NOT NULL DEFAULT true,
  "require_geofence" BOOLEAN NOT NULL DEFAULT true,
  "require_live_photo" BOOLEAN NOT NULL DEFAULT false,
  "block_mock_location" BOOLEAN NOT NULL DEFAULT true,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "checkpoints_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "checkpoints_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "checkpoints_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "checkpoints_floor_plan_id_fkey" FOREIGN KEY ("floor_plan_id") REFERENCES "floor_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "checkpoints_floor_coords_check" CHECK (
    ("floor_x" IS NULL AND "floor_y" IS NULL) OR
    ("floor_x" >= 0.0 AND "floor_x" <= 1.0 AND "floor_y" >= 0.0 AND "floor_y" <= 1.0)
  )
);
CREATE UNIQUE INDEX "checkpoints_tenant_id_code_key" ON "checkpoints"("tenant_id", "code");
CREATE UNIQUE INDEX "checkpoints_tenant_id_nfc_uid_key" ON "checkpoints"("tenant_id", "nfc_uid");
CREATE UNIQUE INDEX "checkpoints_tenant_id_barcode_value_key" ON "checkpoints"("tenant_id", "barcode_value");
CREATE UNIQUE INDEX "checkpoints_tenant_id_qr_payload_token_key" ON "checkpoints"("tenant_id", "qr_payload_token");
CREATE INDEX "checkpoints_tenant_id_site_id_is_active_idx" ON "checkpoints"("tenant_id", "site_id", "is_active");
CREATE INDEX "checkpoints_tenant_id_floor_plan_id_idx" ON "checkpoints"("tenant_id", "floor_plan_id");
CREATE INDEX "checkpoints_location_gist_idx" ON "checkpoints" USING GIST ("location");

CREATE TABLE "routes" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "site_id" UUID NOT NULL,
  "name" VARCHAR(180) NOT NULL,
  "description" TEXT,
  "is_ordered" BOOLEAN NOT NULL DEFAULT true,
  "estimated_duration_minutes" INTEGER NOT NULL DEFAULT 30,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "routes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "routes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "routes_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "routes_tenant_id_site_id_is_active_idx" ON "routes"("tenant_id", "site_id", "is_active");

CREATE TABLE "route_checkpoints" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "route_id" UUID NOT NULL,
  "checkpoint_id" UUID NOT NULL,
  "sequence_order" INTEGER NOT NULL,
  "min_dwell_seconds" INTEGER NOT NULL DEFAULT 0,
  "max_gap_minutes" INTEGER,
  "is_mandatory" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "route_checkpoints_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "route_checkpoints_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "route_checkpoints_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "route_checkpoints_checkpoint_id_fkey" FOREIGN KEY ("checkpoint_id") REFERENCES "checkpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "route_checkpoints_route_id_sequence_order_key" ON "route_checkpoints"("route_id", "sequence_order");
CREATE UNIQUE INDEX "route_checkpoints_route_id_checkpoint_id_sequence_order_key" ON "route_checkpoints"("route_id", "checkpoint_id", "sequence_order");
CREATE INDEX "route_checkpoints_tenant_id_route_id_idx" ON "route_checkpoints"("tenant_id", "route_id");

CREATE TABLE "shifts" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "site_id" UUID NOT NULL,
  "route_id" UUID NOT NULL,
  "assigned_guard_id" UUID,
  "title" VARCHAR(180) NOT NULL,
  "jalali_date" VARCHAR(16) NOT NULL,
  "starts_at" TIMESTAMPTZ(6) NOT NULL,
  "ends_at" TIMESTAMPTZ(6) NOT NULL,
  "recurrence_rule" VARCHAR(255),
  "grace_period_minutes" INTEGER NOT NULL DEFAULT 10,
  "missed_alert_threshold_minutes" INTEGER NOT NULL DEFAULT 15,
  "expected_rounds" INTEGER NOT NULL DEFAULT 1,
  "status" "ShiftStatus" NOT NULL DEFAULT 'SCHEDULED',
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "shifts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shifts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "shifts_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "shifts_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "shifts_assigned_guard_id_fkey" FOREIGN KEY ("assigned_guard_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "shifts_time_range_check" CHECK ("ends_at" > "starts_at")
);
CREATE INDEX "shifts_tenant_id_status_starts_at_idx" ON "shifts"("tenant_id", "status", "starts_at");
CREATE INDEX "shifts_tenant_id_assigned_guard_id_starts_at_idx" ON "shifts"("tenant_id", "assigned_guard_id", "starts_at");
CREATE INDEX "shifts_tenant_id_jalali_date_idx" ON "shifts"("tenant_id", "jalali_date");

CREATE TABLE "patrol_logs" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "site_id" UUID NOT NULL,
  "shift_id" UUID,
  "route_id" UUID,
  "checkpoint_id" UUID NOT NULL,
  "guard_id" UUID NOT NULL,
  "client_event_id" UUID NOT NULL,
  "round_number" INTEGER NOT NULL DEFAULT 1,
  "scan_method" "ScanMethod" NOT NULL,
  "scanned_token_hash" VARCHAR(128),
  "device_scanned_at" TIMESTAMPTZ(6) NOT NULL,
  "server_received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "device_uptime_ms" BIGINT,
  "batch_synced_uptime_ms" BIGINT,
  "reconstructed_scan_at" TIMESTAMPTZ(6),
  "clock_skew_seconds" INTEGER NOT NULL DEFAULT 0,
  "synced_from_offline" BOOLEAN NOT NULL DEFAULT false,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "location" geography(Point, 4326),
  "gps_accuracy_meters" DOUBLE PRECISION,
  "distance_from_checkpoint_meters" DOUBLE PRECISION,
  "is_mock_location_detected" BOOLEAN NOT NULL DEFAULT false,
  "is_geofence_valid" BOOLEAN NOT NULL DEFAULT true,
  "is_time_valid" BOOLEAN NOT NULL DEFAULT true,
  "is_signature_valid" BOOLEAN NOT NULL DEFAULT true,
  "fraud_flags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "verification_status" "PatrolVerificationStatus" NOT NULL DEFAULT 'VERIFIED',
  "photo_url" TEXT,
  "photo_watermark_meta" JSONB,
  "device_info_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "patrol_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patrol_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "patrol_logs_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "patrol_logs_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "patrol_logs_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "patrol_logs_checkpoint_id_fkey" FOREIGN KEY ("checkpoint_id") REFERENCES "checkpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "patrol_logs_guard_id_fkey" FOREIGN KEY ("guard_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "patrol_logs_tenant_id_client_event_id_key" ON "patrol_logs"("tenant_id", "client_event_id");
CREATE INDEX "patrol_logs_tenant_id_shift_id_device_scanned_at_idx" ON "patrol_logs"("tenant_id", "shift_id", "device_scanned_at");
CREATE INDEX "patrol_logs_tenant_id_guard_id_server_received_at_idx" ON "patrol_logs"("tenant_id", "guard_id", "server_received_at");
CREATE INDEX "patrol_logs_tenant_id_checkpoint_id_server_received_at_idx" ON "patrol_logs"("tenant_id", "checkpoint_id", "server_received_at");
CREATE INDEX "patrol_logs_tenant_id_verification_status_server_received_at_idx" ON "patrol_logs"("tenant_id", "verification_status", "server_received_at");
CREATE INDEX "patrol_logs_location_gist_idx" ON "patrol_logs" USING GIST ("location");

CREATE TABLE "incidents" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "site_id" UUID NOT NULL,
  "shift_id" UUID,
  "checkpoint_id" UUID,
  "floor_plan_id" UUID,
  "guard_id" UUID NOT NULL,
  "client_event_id" UUID NOT NULL,
  "incident_type" "IncidentType" NOT NULL DEFAULT 'SECURITY',
  "severity" "IncidentSeverity" NOT NULL DEFAULT 'MEDIUM',
  "status" "IncidentStatus" NOT NULL DEFAULT 'OPEN',
  "title" VARCHAR(200) NOT NULL,
  "description" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "location" geography(Point, 4326),
  "floor_x" DOUBLE PRECISION,
  "floor_y" DOUBLE PRECISION,
  "photo_urls" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "voice_note_url" TEXT,
  "reported_at" TIMESTAMPTZ(6) NOT NULL,
  "server_received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledged_by_id" UUID,
  "acknowledged_at" TIMESTAMPTZ(6),
  "resolved_by_id" UUID,
  "resolved_at" TIMESTAMPTZ(6),
  "resolution_notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "incidents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "incidents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "incidents_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "sites"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "incidents_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "incidents_checkpoint_id_fkey" FOREIGN KEY ("checkpoint_id") REFERENCES "checkpoints"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "incidents_floor_plan_id_fkey" FOREIGN KEY ("floor_plan_id") REFERENCES "floor_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "incidents_guard_id_fkey" FOREIGN KEY ("guard_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "incidents_acknowledged_by_id_fkey" FOREIGN KEY ("acknowledged_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "incidents_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "incidents_tenant_id_client_event_id_key" ON "incidents"("tenant_id", "client_event_id");
CREATE INDEX "incidents_tenant_id_status_severity_reported_at_idx" ON "incidents"("tenant_id", "status", "severity", "reported_at");
CREATE INDEX "incidents_tenant_id_incident_type_reported_at_idx" ON "incidents"("tenant_id", "incident_type", "reported_at");
CREATE INDEX "incidents_location_gist_idx" ON "incidents" USING GIST ("location");

CREATE TABLE "subscriptions" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "plan_code" VARCHAR(64) NOT NULL,
  "plan_name" VARCHAR(120) NOT NULL,
  "provider" "SubscriptionProvider" NOT NULL DEFAULT 'MANUAL',
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'TRIAL',
  "max_guards" INTEGER NOT NULL DEFAULT 5,
  "max_checkpoints" INTEGER NOT NULL DEFAULT 25,
  "max_sites" INTEGER NOT NULL DEFAULT 2,
  "max_storage_mb" INTEGER NOT NULL DEFAULT 1024,
  "starts_at" TIMESTAMPTZ(6) NOT NULL,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "auto_renew" BOOLEAN NOT NULL DEFAULT false,
  "external_sku" VARCHAR(128),
  "external_purchase_token" TEXT,
  "external_order_id" VARCHAR(160),
  "last_verified_at" TIMESTAMPTZ(6),
  "raw_receipt_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "subscriptions_tenant_id_status_expires_at_idx" ON "subscriptions"("tenant_id", "status", "expires_at");
CREATE INDEX "subscriptions_provider_external_order_id_idx" ON "subscriptions"("provider", "external_order_id");

CREATE TABLE "billing_transactions" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "subscription_id" UUID,
  "provider" "SubscriptionProvider" NOT NULL,
  "status" "BillingTransactionStatus" NOT NULL DEFAULT 'PENDING',
  "amount_irr" BIGINT NOT NULL DEFAULT 0,
  "currency" VARCHAR(8) NOT NULL DEFAULT 'IRR',
  "external_order_id" VARCHAR(160),
  "purchase_token_hash" VARCHAR(128),
  "sku" VARCHAR(128),
  "verification_output" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "verified_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "billing_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "billing_transactions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "billing_transactions_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "billing_transactions_provider_external_order_id_key" ON "billing_transactions"("provider", "external_order_id");
CREATE INDEX "billing_transactions_tenant_id_created_at_idx" ON "billing_transactions"("tenant_id", "created_at");

CREATE TABLE "webhooks" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "name" VARCHAR(140) NOT NULL,
  "target_url" TEXT NOT NULL,
  "signing_secret_enc" TEXT NOT NULL,
  "subscribed_events" "WebhookEvent"[] NOT NULL,
  "custom_headers_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "max_retries" INTEGER NOT NULL DEFAULT 5,
  "timeout_ms" INTEGER NOT NULL DEFAULT 8000,
  "consecutive_failures" INTEGER NOT NULL DEFAULT 0,
  "last_triggered_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhooks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "webhooks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "webhooks_tenant_id_is_active_idx" ON "webhooks"("tenant_id", "is_active");

CREATE TABLE "webhook_deliveries" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID NOT NULL,
  "webhook_id" UUID NOT NULL,
  "event_type" "WebhookEvent" NOT NULL,
  "payload_json" JSONB NOT NULL,
  "status" "WebhookDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "response_status" INTEGER,
  "response_body" TEXT,
  "error_message" TEXT,
  "next_retry_at" TIMESTAMPTZ(6),
  "delivered_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "webhook_deliveries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "webhook_deliveries_webhook_id_fkey" FOREIGN KEY ("webhook_id") REFERENCES "webhooks"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "webhook_deliveries_tenant_id_webhook_id_created_at_idx" ON "webhook_deliveries"("tenant_id", "webhook_id", "created_at");
CREATE INDEX "webhook_deliveries_status_next_retry_at_idx" ON "webhook_deliveries"("status", "next_retry_at");

CREATE TABLE "feature_flags" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID,
  "flag_key" VARCHAR(100) NOT NULL,
  "is_enabled" BOOLEAN NOT NULL DEFAULT false,
  "rollout_percentage" INTEGER NOT NULL DEFAULT 100,
  "config_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "description" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "feature_flags_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "feature_flags_rollout_check" CHECK ("rollout_percentage" >= 0 AND "rollout_percentage" <= 100)
);
CREATE UNIQUE INDEX "feature_flags_tenant_id_flag_key_key" ON "feature_flags"("tenant_id", "flag_key");
CREATE UNIQUE INDEX "feature_flags_global_flag_key_unique" ON "feature_flags"("flag_key") WHERE "tenant_id" IS NULL;
CREATE INDEX "feature_flags_flag_key_idx" ON "feature_flags"("flag_key");

CREATE TABLE "audit_logs" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "tenant_id" UUID,
  "actor_user_id" UUID,
  "actor_api_key_id" UUID,
  "actor_role" "UserRole",
  "action" VARCHAR(120) NOT NULL,
  "resource_type" VARCHAR(80) NOT NULL,
  "resource_id" VARCHAR(128),
  "ip_address" VARCHAR(64),
  "user_agent" TEXT,
  "request_id" VARCHAR(64),
  "old_values_json" JSONB,
  "new_values_json" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "audit_logs_actor_api_key_id_fkey" FOREIGN KEY ("actor_api_key_id") REFERENCES "api_keys"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "audit_logs_tenant_id_created_at_idx" ON "audit_logs"("tenant_id", "created_at" DESC);
CREATE INDEX "audit_logs_tenant_id_resource_type_resource_id_idx" ON "audit_logs"("tenant_id", "resource_type", "resource_id");
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at" DESC);

-- 5. PostGIS Geography Sync Triggers
CREATE TRIGGER trg_sites_sync_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON "sites"
  FOR EACH ROW EXECUTE FUNCTION sync_geography_point();

CREATE TRIGGER trg_checkpoints_sync_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON "checkpoints"
  FOR EACH ROW EXECUTE FUNCTION sync_geography_point();

CREATE TRIGGER trg_patrol_logs_sync_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON "patrol_logs"
  FOR EACH ROW EXECUTE FUNCTION sync_geography_point();

CREATE TRIGGER trg_incidents_sync_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON "incidents"
  FOR EACH ROW EXECUTE FUNCTION sync_geography_point();

-- 6. PostgreSQL Row-Level Security (RLS) Policies for Strict Multi-Tenant Isolation

-- Tenants table: tenant can read its own record; Super Admin can manage all
ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenants" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_tenants" ON "tenants"
  USING (app_is_super_admin() OR id = app_current_tenant_id())
  WITH CHECK (app_is_super_admin() OR id = app_current_tenant_id());

-- Users table: tenant sees its own users; Super Admin sees all
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_users" ON "users"
  USING (app_is_super_admin() OR tenant_id = app_current_tenant_id())
  WITH CHECK (app_is_super_admin() OR tenant_id = app_current_tenant_id());

-- Refresh Tokens
ALTER TABLE "refresh_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "refresh_tokens" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation_refresh_tokens" ON "refresh_tokens"
  USING (app_is_super_admin() OR tenant_id = app_current_tenant_id())
  WITH CHECK (app_is_super_admin() OR tenant_id = app_current_tenant_id());

-- Strictly tenant-owned tables (macro loop)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'api_keys',
    'sites',
    'floor_plans',
    'checkpoints',
    'routes',
    'route_checkpoints',
    'shifts',
    'patrol_logs',
    'incidents',
    'subscriptions',
    'billing_transactions',
    'webhooks',
    'webhook_deliveries'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (app_is_super_admin() OR tenant_id = app_current_tenant_id()) WITH CHECK (app_is_super_admin() OR tenant_id = app_current_tenant_id());',
      'tenant_isolation_' || tbl,
      tbl
    );
  END LOOP;
END $$;

-- Feature Flags: tenants can READ global defaults (tenant_id IS NULL) + their own overrides;
-- tenants can only WRITE their own overrides (Super Admin manages global flags).
ALTER TABLE "feature_flags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "feature_flags" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read_feature_flags" ON "feature_flags"
  FOR SELECT
  USING (app_is_super_admin() OR tenant_id IS NULL OR tenant_id = app_current_tenant_id());
CREATE POLICY "tenant_write_feature_flags" ON "feature_flags"
  FOR ALL
  USING (app_is_super_admin() OR tenant_id = app_current_tenant_id())
  WITH CHECK (app_is_super_admin() OR tenant_id = app_current_tenant_id());

-- Audit Logs: tenants can read/append their own logs; immutable (no UPDATE/DELETE for non-SuperAdmin)
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read_audit_logs" ON "audit_logs"
  FOR SELECT
  USING (app_is_super_admin() OR tenant_id = app_current_tenant_id());
CREATE POLICY "tenant_insert_audit_logs" ON "audit_logs"
  FOR INSERT
  WITH CHECK (app_is_super_admin() OR tenant_id = app_current_tenant_id());
