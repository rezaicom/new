import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  calculateHaversineMeters,
  signCheckpointQrToken,
  verifyCheckpointQrToken,
  evaluatePatrolAntiFraud,
  FraudFlag,
} from './anti-fraud.engine';

describe('Anti-Fraud Verification Engine', () => {
  it('calculates Haversine distance accurately in meters', () => {
    // ~111 meters north along longitude 51.2311 in Tehran
    const d = calculateHaversineMeters(35.7014, 51.2311, 35.7024, 51.2311);
    assert.ok(d > 108 && d < 114, `Expected ~111m, got ${d}`);
  });

  it('signs and verifies checkpoint QR tokens using HMAC-SHA256', () => {
    const secret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const token = signCheckpointQrToken(secret, 'cp-uuid-001', 1);
    assert.equal(verifyCheckpointQrToken(secret, 'cp-uuid-001', 1, token), true);
    assert.equal(verifyCheckpointQrToken(secret, 'cp-uuid-001', 2, token), false);
    assert.equal(verifyCheckpointQrToken(secret, 'cp-uuid-001', 1, `${token}x`), false);
  });

  it('rejects scans with mock GPS or outside geofence and flags clock tampering', () => {
    const serverNow = new Date('2026-12-27T12:00:00.000Z');
    // Offline scan happened 10 minutes ago (600_000 ms uptime delta), but phone clock claims 1 hour ago
    const evalResult = evaluatePatrolAntiFraud({
      checkpoint: {
        latitude: 35.7014,
        longitude: 51.2311,
        geofenceRadiusMeters: 30,
        requireNfc: false,
        requireGeofence: true,
        requireLivePhoto: true,
        blockMockLocation: true,
      },
      scan: {
        scanMethod: 'QR',
        isSignatureValid: true,
        latitude: 35.7025, // ~122m away (> 30m)
        longitude: 51.2311,
        isMockLocationDetected: true,
        hasLivePhoto: false,
        deviceScannedAt: new Date('2026-12-27T11:00:00.000Z'),
        deviceUptimeMs: 1_000_000,
      },
      serverReceivedAt: serverNow,
      deviceCurrentUptimeMs: 1_600_000,
      maxAllowedClockSkewSeconds: 120,
    });

    assert.equal(evalResult.verificationStatus, 'REJECTED');
    assert.ok(evalResult.fraudFlags.includes(FraudFlag.MOCK_LOCATION_DETECTED));
    assert.ok(evalResult.fraudFlags.includes(FraudFlag.OUTSIDE_GEOFENCE));
    assert.ok(evalResult.fraudFlags.includes(FraudFlag.LIVE_PHOTO_REQUIRED));
    assert.ok(evalResult.fraudFlags.includes(FraudFlag.CLOCK_TAMPERING_SUSPECTED));
    assert.equal(evalResult.clockSkewSeconds, 3000);
  });

  it('verifies clean offline scan when monotonic uptime matches device clock', () => {
    const serverNow = new Date('2026-12-27T12:00:00.000Z');
    const evalResult = evaluatePatrolAntiFraud({
      checkpoint: {
        latitude: 35.7014,
        longitude: 51.2311,
        geofenceRadiusMeters: 35,
        requireNfc: true,
        requireGeofence: true,
        requireLivePhoto: true,
        blockMockLocation: true,
      },
      scan: {
        scanMethod: 'NFC',
        isSignatureValid: true,
        latitude: 35.70145,
        longitude: 51.23112,
        isMockLocationDetected: false,
        hasLivePhoto: true,
        deviceScannedAt: new Date('2026-12-27T11:50:00.000Z'),
        deviceUptimeMs: 5_000_000,
      },
      serverReceivedAt: serverNow,
      deviceCurrentUptimeMs: 5_600_000,
      maxAllowedClockSkewSeconds: 120,
    });

    assert.equal(evalResult.verificationStatus, 'VERIFIED');
    assert.equal(evalResult.fraudFlags.length, 0);
    assert.equal(evalResult.isGeofenceValid, true);
    assert.equal(evalResult.isTimeValid, true);
  });
});
