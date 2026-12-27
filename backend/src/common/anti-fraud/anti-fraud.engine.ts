import * as crypto from 'crypto';
import { PatrolVerificationStatus } from '@prisma/client';

const EARTH_RADIUS_METERS = 6371008.8;

export enum FraudFlag {
  MOCK_LOCATION_DETECTED = 'MOCK_LOCATION_DETECTED',
  OUTSIDE_GEOFENCE = 'OUTSIDE_GEOFENCE',
  MISSING_GPS_COORDINATES = 'MISSING_GPS_COORDINATES',
  INVALID_QR_SIGNATURE = 'INVALID_QR_SIGNATURE',
  NFC_REQUIRED = 'NFC_REQUIRED',
  LIVE_PHOTO_REQUIRED = 'LIVE_PHOTO_REQUIRED',
  CLOCK_TAMPERING_SUSPECTED = 'CLOCK_TAMPERING_SUSPECTED',
  UPTIME_ROLLBACK_DETECTED = 'UPTIME_ROLLBACK_DETECTED',
}

/**
 * Great-circle Haversine distance in meters between two WGS-84 coordinates.
 */
export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c * 100) / 100;
}

/**
 * Generates a tamper-resistant HMAC-SHA256 signed QR payload string for a checkpoint.
 * Format: `PG1.<checkpointId>.<qrVersion>.<hmacBase64Url16>`
 */
export function signCheckpointQrToken(
  tenantSecretHex: string,
  checkpointId: string,
  qrVersion: number,
): string {
  const payload = `PG1.${checkpointId}.${qrVersion}`;
  const sig = crypto
    .createHmac('sha256', Buffer.from(tenantSecretHex, 'hex'))
    .update(payload)
    .digest('base64url')
    .slice(0, 22);
  return `${payload}.${sig}`;
}

/**
 * Constant-time verification of a signed QR payload against the tenant's HMAC key.
 */
export function verifyCheckpointQrToken(
  tenantSecretHex: string,
  checkpointId: string,
  qrVersion: number,
  scannedToken: string,
): boolean {
  const expected = signCheckpointQrToken(tenantSecretHex, checkpointId, qrVersion);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(scannedToken, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface TimeSyncInput {
  serverReceivedAt: Date;
  deviceScannedAt: Date;
  deviceUptimeMs?: number;
  deviceCurrentUptimeMs?: number;
  maxAllowedSkewSeconds: number;
}

export interface TimeSyncResult {
  reconstructedScanAt: Date;
  clockSkewSeconds: number;
  isTimeValid: boolean;
  flags: FraudFlag[];
}

/**
 * Validates offline queued timestamps using Android/device monotonic uptime delta
 * to detect phone clock manipulation.
 */
export function evaluateMonotonicTimeSync(input: TimeSyncInput): TimeSyncResult {
  const flags: FraudFlag[] = [];
  let reconstructedScanAt = input.serverReceivedAt;

  if (
    typeof input.deviceUptimeMs === 'number' &&
    typeof input.deviceCurrentUptimeMs === 'number'
  ) {
    const elapsedSinceScanMs = input.deviceCurrentUptimeMs - input.deviceUptimeMs;
    if (elapsedSinceScanMs < -5000) {
      // Negative delta indicates reboot or forged monotonic uptime
      flags.push(FraudFlag.UPTIME_ROLLBACK_DETECTED);
    } else {
      const clampedElapsedMs = Math.max(0, elapsedSinceScanMs);
      reconstructedScanAt = new Date(input.serverReceivedAt.getTime() - clampedElapsedMs);
    }
  }

  const clockSkewSeconds = Math.round(
    Math.abs(reconstructedScanAt.getTime() - input.deviceScannedAt.getTime()) / 1000,
  );

  if (clockSkewSeconds > input.maxAllowedSkewSeconds) {
    flags.push(FraudFlag.CLOCK_TAMPERING_SUSPECTED);
  }

  return {
    reconstructedScanAt,
    clockSkewSeconds,
    isTimeValid: flags.length === 0,
    flags,
  };
}

export interface PatrolAntiFraudInput {
  checkpoint: {
    latitude: number | null;
    longitude: number | null;
    geofenceRadiusMeters: number;
    requireNfc: boolean;
    requireGeofence: boolean;
    requireLivePhoto: boolean;
    blockMockLocation: boolean;
  };
  scan: {
    scanMethod: 'QR' | 'BARCODE' | 'NFC' | 'MANUAL_OVERRIDE';
    isSignatureValid: boolean;
    latitude?: number | null;
    longitude?: number | null;
    isMockLocationDetected: boolean;
    hasLivePhoto: boolean;
    deviceScannedAt: Date;
    deviceUptimeMs?: number;
  };
  serverReceivedAt: Date;
  deviceCurrentUptimeMs?: number;
  maxAllowedClockSkewSeconds?: number;
}

export interface PatrolAntiFraudEvaluation {
  verificationStatus: PatrolVerificationStatus;
  distanceFromCheckpointMeters: number | null;
  isGeofenceValid: boolean;
  isTimeValid: boolean;
  reconstructedScanAt: Date;
  clockSkewSeconds: number;
  fraudFlags: FraudFlag[];
}

/**
 * Core Anti-Fraud Policy Evaluator invoked during single and batch patrol scan ingestion.
 */
export function evaluatePatrolAntiFraud(input: PatrolAntiFraudInput): PatrolAntiFraudEvaluation {
  const fraudFlags: FraudFlag[] = [];
  let isGeofenceValid = true;
  let distanceFromCheckpointMeters: number | null = null;

  // 1. Tag cryptographic / UID validation
  if (!input.scan.isSignatureValid) {
    fraudFlags.push(FraudFlag.INVALID_QR_SIGNATURE);
  }

  // 2. NFC factor enforcement
  if (input.checkpoint.requireNfc && input.scan.scanMethod !== 'NFC') {
    fraudFlags.push(FraudFlag.NFC_REQUIRED);
  }

  // 3. Mock GPS detection enforcement
  if (input.checkpoint.blockMockLocation && input.scan.isMockLocationDetected) {
    fraudFlags.push(FraudFlag.MOCK_LOCATION_DETECTED);
  }

  // 4. Haversine Geofencing
  if (
    input.checkpoint.latitude !== null &&
    input.checkpoint.longitude !== null &&
    typeof input.scan.latitude === 'number' &&
    typeof input.scan.longitude === 'number'
  ) {
    distanceFromCheckpointMeters = calculateHaversineMeters(
      input.checkpoint.latitude,
      input.checkpoint.longitude,
      input.scan.latitude,
      input.scan.longitude,
    );
    if (
      input.checkpoint.requireGeofence &&
      distanceFromCheckpointMeters > input.checkpoint.geofenceRadiusMeters
    ) {
      isGeofenceValid = false;
      fraudFlags.push(FraudFlag.OUTSIDE_GEOFENCE);
    }
  } else if (input.checkpoint.requireGeofence) {
    isGeofenceValid = false;
    fraudFlags.push(FraudFlag.MISSING_GPS_COORDINATES);
  }

  // 5. Live camera evidence requirement
  if (input.checkpoint.requireLivePhoto && !input.scan.hasLivePhoto) {
    fraudFlags.push(FraudFlag.LIVE_PHOTO_REQUIRED);
  }

  // 6. Server-side monotonic time sync
  const timeSync = evaluateMonotonicTimeSync({
    serverReceivedAt: input.serverReceivedAt,
    deviceScannedAt: input.scan.deviceScannedAt,
    deviceUptimeMs: input.scan.deviceUptimeMs,
    deviceCurrentUptimeMs: input.deviceCurrentUptimeMs,
    maxAllowedSkewSeconds: input.maxAllowedClockSkewSeconds ?? 120,
  });
  fraudFlags.push(...timeSync.flags);

  // Hard rejections vs reviewable flags
  const hardRejectionFlags = new Set<FraudFlag>([
    FraudFlag.INVALID_QR_SIGNATURE,
    FraudFlag.MOCK_LOCATION_DETECTED,
    FraudFlag.OUTSIDE_GEOFENCE,
    FraudFlag.NFC_REQUIRED,
  ]);

  let verificationStatus: PatrolVerificationStatus = PatrolVerificationStatus.VERIFIED;
  if (fraudFlags.some((f) => hardRejectionFlags.has(f))) {
    verificationStatus = PatrolVerificationStatus.REJECTED;
  } else if (fraudFlags.length > 0) {
    verificationStatus = PatrolVerificationStatus.FLAGGED;
  }

  return {
    verificationStatus,
    distanceFromCheckpointMeters,
    isGeofenceValid,
    isTimeValid: timeSync.isTimeValid,
    reconstructedScanAt: timeSync.reconstructedScanAt,
    clockSkewSeconds: timeSync.clockSkewSeconds,
    fraudFlags,
  };
}
