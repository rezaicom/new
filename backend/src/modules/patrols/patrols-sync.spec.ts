import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { PatrolVerificationStatus, ScanMethod, WebhookEvent } from '@prisma/client';
import { PatrolsService } from './patrols.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { encryptSecret } from '../../common/crypto/crypto.util';
import { signCheckpointQrToken, FraudFlag } from '../../common/anti-fraud/anti-fraud.engine';

describe('PatrolsService — Idempotent Offline Batch Sync & Anti-Fraud', () => {
  it('verifies clean signed QR scan, skips duplicates on retry, and rejects fraudulent scans with webhook triggers', async () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const guardId = '22222222-2222-4222-8222-222222222222';
    const checkpointId = '33333333-3333-4333-8333-333333333333';
    const tenantHexSecret = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    const validQr = signCheckpointQrToken(tenantHexSecret, checkpointId, 1);

    const storedLogs = new Map<string, Record<string, unknown>>();
    const emittedEvents: Array<{ eventType: WebhookEvent; data: Record<string, unknown> }> = [];

    const fakePrisma = {
      withTenantTransaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          tenant: {
            findUnique: async () => ({
              id: tenantId,
              qrSigningKeyEnc: encryptSecret(tenantHexSecret),
              antiFraudPolicyJson: { maxAllowedClockSkewSeconds: 120 },
            }),
          },
          checkpoint: {
            findFirst: async () => ({
              id: checkpointId,
              tenantId,
              siteId: 'site-1',
              code: 'CP-001',
              title: 'درب ورودی',
              qrVersion: 1,
              qrPayloadToken: validQr,
              latitude: 35.7014,
              longitude: 51.2311,
              geofenceRadiusMeters: 30,
              requireNfc: false,
              requireGeofence: true,
              requireLivePhoto: false,
              blockMockLocation: true,
            }),
          },
          patrolLog: {
            findUnique: async ({
              where,
            }: {
              where: { tenantId_clientEventId: { tenantId: string; clientEventId: string } };
            }) => storedLogs.get(where.tenantId_clientEventId.clientEventId) ?? null,
            create: async ({ data }: { data: Record<string, unknown> }) => {
              const record = { id: `log-${storedLogs.size + 1}`, ...data };
              storedLogs.set(data.clientEventId as string, record);
              return record;
            },
          },
        }),
    };

    const fakeWebhooks = {
      dispatchEvent: async (
        _tid: string,
        eventType: WebhookEvent,
        data: Record<string, unknown>,
      ) => {
        emittedEvents.push({ eventType, data });
        return 1;
      },
    };

    const tenantContext = new TenantContextService();
    const service = new PatrolsService(fakePrisma as never, tenantContext, fakeWebhooks as never);

    await tenantContext.run(
      { tenantId, userId: guardId, isSuperAdmin: false, requestId: 'sync-test' },
      async () => {
        const now = new Date();
        const fiveMinAgo = new Date(now.getTime() - 5 * 60 * 1000);
        const evtClean = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        const evtFraud = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

        // Batch 1: one clean scan + one fraudulent scan (mock GPS + outside geofence)
        const res1 = await service.syncBatch({
          deviceCurrentUptimeMs: 1_300_000,
          scans: [
            {
              clientEventId: evtClean,
              scanMethod: ScanMethod.QR,
              scannedPayload: validQr,
              deviceScannedAt: fiveMinAgo.toISOString(),
              deviceUptimeMs: 1_000_000,
              latitude: 35.70142,
              longitude: 51.23111,
              isMockLocationDetected: false,
              syncedFromOffline: true,
            },
            {
              clientEventId: evtFraud,
              scanMethod: ScanMethod.QR,
              scannedPayload: validQr,
              deviceScannedAt: fiveMinAgo.toISOString(),
              deviceUptimeMs: 1_000_000,
              latitude: 35.705, // ~400m outside 30m geofence
              longitude: 51.23111,
              isMockLocationDetected: true,
              syncedFromOffline: true,
            },
          ],
        });

        assert.equal(res1.results.length, 2);
        assert.equal(res1.results[0].status, 'accepted');
        assert.equal(res1.results[0].duplicate, false);
        assert.equal(res1.results[0].verificationStatus, PatrolVerificationStatus.VERIFIED);

        assert.equal(res1.results[1].status, 'rejected');
        assert.equal(res1.results[1].verificationStatus, PatrolVerificationStatus.REJECTED);
        assert.ok(res1.results[1].fraudFlags.includes(FraudFlag.MOCK_LOCATION_DETECTED));
        assert.ok(res1.results[1].fraudFlags.includes(FraudFlag.OUTSIDE_GEOFENCE));

        // Verify webhooks emitted (2 CHECKPOINT_SCANNED + 1 FRAUD_DETECTED)
        assert.equal(
          emittedEvents.filter((e) => e.eventType === WebhookEvent.CHECKPOINT_SCANNED).length,
          2,
        );
        assert.equal(
          emittedEvents.filter((e) => e.eventType === WebhookEvent.FRAUD_DETECTED).length,
          1,
        );

        // Batch 2: retry exact same evtClean -> idempotent duplicate!
        const res2 = await service.syncBatch({
          deviceCurrentUptimeMs: 1_350_000,
          scans: [
            {
              clientEventId: evtClean,
              scanMethod: ScanMethod.QR,
              scannedPayload: validQr,
              deviceScannedAt: fiveMinAgo.toISOString(),
              deviceUptimeMs: 1_000_000,
              latitude: 35.70142,
              longitude: 51.23111,
            },
          ],
        });

        assert.equal(res2.results[0].duplicate, true);
        assert.equal(res2.results[0].patrolLogId, res1.results[0].patrolLogId);
        assert.equal(storedLogs.size, 2); // No duplicate row inserted!
      },
    );
  });
});
