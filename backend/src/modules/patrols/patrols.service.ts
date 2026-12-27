import { Injectable } from '@nestjs/common';
import {
  PatrolVerificationStatus,
  Prisma,
  ScanMethod,
  WebhookEvent,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { decryptSecret, sha256Hex } from '../../common/crypto/crypto.util';
import { saveBase64PatrolPhoto } from '../../common/storage/upload.util';
import {
  evaluatePatrolAntiFraud,
  verifyCheckpointQrToken,
} from '../../common/anti-fraud/anti-fraud.engine';
import { WebhooksService } from '../webhooks/webhooks.service';
import { OfflinePatrolScanItemDto, PatrolBatchSyncDto } from './dto/patrol-sync.dto';

export interface PatrolSyncItemResult {
  clientEventId: string;
  patrolLogId: string | null;
  duplicate: boolean;
  status: 'accepted' | 'flagged' | 'rejected';
  verificationStatus: PatrolVerificationStatus;
  distanceFromCheckpointMeters: number | null;
  clockSkewSeconds: number;
  fraudFlags: string[];
  error?: string;
}

@Injectable()
export class PatrolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly webhooks: WebhooksService,
  ) {}

  /**
   * Idempotent offline/online batch scan ingestion running every scan through the
   * Anti-Fraud Verification Engine (Haversine geofence, HMAC QR / NFC / Code128,
   * Mock GPS detection, monotonic uptime clock-skew reconstruction, live photo check).
   */
  async syncBatch(dto: PatrolBatchSyncDto): Promise<{
    serverTimeUtc: string;
    results: PatrolSyncItemResult[];
  }> {
    const tenantId = this.tenantContext.requireTenantId();
    const guardId = this.tenantContext.requireUserId();
    const serverReceivedAt = new Date();

    const tenant = await this.prisma.withTenantTransaction((tx) =>
      tx.tenant.findUnique({ where: { id: tenantId } }),
    );
    const tenantSecret = tenant ? decryptSecret(tenant.qrSigningKeyEnc) : '';
    const antiFraudPolicy = (tenant?.antiFraudPolicyJson as Record<string, unknown>) ?? {};
    const maxAllowedClockSkewSeconds = Number(
      antiFraudPolicy.maxAllowedClockSkewSeconds ??
        process.env.MAX_ALLOWED_CLOCK_SKEW_SECONDS ??
        120,
    );

    const results: PatrolSyncItemResult[] = [];

    for (const scan of dto.scans) {
      const itemResult = await this.ingestSingleScan({
        tenantId,
        guardId,
        tenantSecret,
        serverReceivedAt,
        deviceCurrentUptimeMs: dto.deviceCurrentUptimeMs,
        maxAllowedClockSkewSeconds,
        scan,
      });
      results.push(itemResult);
    }

    return {
      serverTimeUtc: serverReceivedAt.toISOString(),
      results,
    };
  }

  private mapClientStatus(status: PatrolVerificationStatus): 'accepted' | 'flagged' | 'rejected' {
    if (status === PatrolVerificationStatus.VERIFIED) return 'accepted';
    if (status === PatrolVerificationStatus.FLAGGED) return 'flagged';
    return 'rejected';
  }

  private async ingestSingleScan(params: {
    tenantId: string;
    guardId: string;
    tenantSecret: string;
    serverReceivedAt: Date;
    deviceCurrentUptimeMs?: number;
    maxAllowedClockSkewSeconds: number;
    scan: OfflinePatrolScanItemDto;
  }): Promise<PatrolSyncItemResult> {
    const { tenantId, guardId, scan } = params;

    // 1. Idempotency check on (tenant_id, client_event_id)
    const existing = await this.prisma.withTenantTransaction((tx) =>
      tx.patrolLog.findUnique({
        where: {
          tenantId_clientEventId: { tenantId, clientEventId: scan.clientEventId },
        },
      }),
    );

    if (existing) {
      return {
        clientEventId: scan.clientEventId,
        patrolLogId: existing.id,
        duplicate: true,
        status: this.mapClientStatus(existing.verificationStatus),
        verificationStatus: existing.verificationStatus,
        distanceFromCheckpointMeters: existing.distanceFromCheckpoint,
        clockSkewSeconds: existing.clockSkewSeconds,
        fraudFlags: existing.fraudFlags,
      };
    }

    // 2. Resolve checkpoint & verify tag signature / UID
    const payload = scan.scannedPayload.trim();
    const resolution = await this.resolveCheckpointAndVerify(
      tenantId,
      params.tenantSecret,
      scan.scanMethod,
      payload,
    );

    if (!resolution.checkpoint) {
      return {
        clientEventId: scan.clientEventId,
        patrolLogId: null,
        duplicate: false,
        status: 'rejected',
        verificationStatus: PatrolVerificationStatus.REJECTED,
        distanceFromCheckpointMeters: null,
        clockSkewSeconds: 0,
        fraudFlags: ['UNKNOWN_CHECKPOINT_OR_TAG'],
        error: 'Scanned QR, barcode, or NFC tag does not match any active checkpoint in this tenant.',
      };
    }

    const cp = resolution.checkpoint;

    // 3. Optional live camera photo persistence
    let photoUrl: string | null = null;
    if (scan.photoBase64) {
      try {
        photoUrl = await saveBase64PatrolPhoto(tenantId, scan.photoBase64);
      } catch {
        photoUrl = null;
      }
    }

    // 4. Evaluate Anti-Fraud Rules
    const evaluation = evaluatePatrolAntiFraud({
      checkpoint: {
        latitude: cp.latitude,
        longitude: cp.longitude,
        geofenceRadiusMeters: cp.geofenceRadiusMeters,
        requireNfc: cp.requireNfc,
        requireGeofence: cp.requireGeofence,
        requireLivePhoto: cp.requireLivePhoto,
        blockMockLocation: cp.blockMockLocation,
      },
      scan: {
        scanMethod: scan.scanMethod,
        isSignatureValid: resolution.isSignatureValid,
        latitude: scan.latitude ?? null,
        longitude: scan.longitude ?? null,
        isMockLocationDetected: Boolean(scan.isMockLocationDetected),
        hasLivePhoto: Boolean(photoUrl),
        deviceScannedAt: new Date(scan.deviceScannedAt),
        deviceUptimeMs: scan.deviceUptimeMs,
      },
      serverReceivedAt: params.serverReceivedAt,
      deviceCurrentUptimeMs: params.deviceCurrentUptimeMs,
      maxAllowedClockSkewSeconds: params.maxAllowedClockSkewSeconds,
    });

    // 5. Persist PatrolLog inside RLS-isolated transaction
    const log = await this.prisma.withTenantTransaction(async (tx) => {
      let routeId: string | null = null;
      if (scan.shiftId) {
        const shift = await tx.shift.findFirst({
          where: { id: scan.shiftId, tenantId },
          select: { routeId: true },
        });
        routeId = shift?.routeId ?? null;
      }

      return tx.patrolLog.create({
        data: {
          tenantId,
          siteId: cp.siteId,
          shiftId: scan.shiftId ?? null,
          routeId,
          checkpointId: cp.id,
          guardId,
          clientEventId: scan.clientEventId,
          roundNumber: scan.roundNumber ?? 1,
          scanMethod: scan.scanMethod,
          scannedTokenHash: sha256Hex(payload),
          deviceScannedAt: new Date(scan.deviceScannedAt),
          serverReceivedAt: params.serverReceivedAt,
          deviceUptimeMs:
            typeof scan.deviceUptimeMs === 'number' ? BigInt(scan.deviceUptimeMs) : null,
          batchSyncedUptimeMs:
            typeof params.deviceCurrentUptimeMs === 'number'
              ? BigInt(params.deviceCurrentUptimeMs)
              : null,
          reconstructedScanAt: evaluation.reconstructedScanAt,
          clockSkewSeconds: evaluation.clockSkewSeconds,
          syncedFromOffline: Boolean(scan.syncedFromOffline),
          latitude: scan.latitude ?? null,
          longitude: scan.longitude ?? null,
          gpsAccuracyMeters: scan.gpsAccuracyMeters ?? null,
          distanceFromCheckpoint: evaluation.distanceFromCheckpointMeters,
          isMockLocationDetected: Boolean(scan.isMockLocationDetected),
          isGeofenceValid: evaluation.isGeofenceValid,
          isTimeValid: evaluation.isTimeValid,
          isSignatureValid: resolution.isSignatureValid,
          fraudFlags: evaluation.fraudFlags,
          verificationStatus: evaluation.verificationStatus,
          photoUrl,
          photoWatermarkMeta: (scan.photoWatermarkMeta ?? undefined) as
            | Prisma.InputJsonValue
            | undefined,
          deviceInfoJson: (scan.deviceInfo ?? {}) as Prisma.InputJsonValue,
          notes: scan.notes ?? null,
        },
      });
    });

    // 6. Emit Outbound Webhooks asynchronously via BullMQ
    const webhookPayload = {
      patrolLogId: log.id,
      checkpointId: cp.id,
      checkpointCode: cp.code,
      checkpointTitle: cp.title,
      guardId,
      shiftId: log.shiftId,
      scanMethod: log.scanMethod,
      verificationStatus: log.verificationStatus,
      distanceFromCheckpointMeters: evaluation.distanceFromCheckpointMeters,
      fraudFlags: evaluation.fraudFlags,
      scannedAt: evaluation.reconstructedScanAt.toISOString(),
    };

    this.webhooks
      .dispatchEvent(tenantId, WebhookEvent.CHECKPOINT_SCANNED, webhookPayload)
      .catch(() => undefined);

    if (evaluation.fraudFlags.length > 0) {
      this.webhooks
        .dispatchEvent(tenantId, WebhookEvent.FRAUD_DETECTED, webhookPayload)
        .catch(() => undefined);
    }

    return {
      clientEventId: scan.clientEventId,
      patrolLogId: log.id,
      duplicate: false,
      status: this.mapClientStatus(evaluation.verificationStatus),
      verificationStatus: evaluation.verificationStatus,
      distanceFromCheckpointMeters: evaluation.distanceFromCheckpointMeters,
      clockSkewSeconds: evaluation.clockSkewSeconds,
      fraudFlags: evaluation.fraudFlags,
    };
  }

  private async resolveCheckpointAndVerify(
    tenantId: string,
    tenantSecret: string,
    scanMethod: ScanMethod,
    payload: string,
  ) {
    return this.prisma.withTenantTransaction(async (tx) => {
      if (scanMethod === ScanMethod.NFC) {
        const cp = await tx.checkpoint.findFirst({
          where: { tenantId, nfcUid: payload.toUpperCase(), isActive: true, deletedAt: null },
        });
        return { checkpoint: cp, isSignatureValid: Boolean(cp) };
      }

      if (scanMethod === ScanMethod.BARCODE) {
        const cp = await tx.checkpoint.findFirst({
          where: { tenantId, barcodeValue: payload, isActive: true, deletedAt: null },
        });
        return { checkpoint: cp, isSignatureValid: Boolean(cp) };
      }

      // QR: supports signed `PG1.<checkpointId>.<qrVersion>.<hmac>` or direct seeded token lookup
      if (payload.startsWith('PG1.')) {
        const parts = payload.split('.');
        if (parts.length === 4) {
          const [, checkpointId, versionStr] = parts;
          const cp = await tx.checkpoint.findFirst({
            where: { id: checkpointId, tenantId, isActive: true, deletedAt: null },
          });
          if (!cp) return { checkpoint: null, isSignatureValid: false };
          const versionNum = Number(versionStr);
          const sigValid =
            versionNum === cp.qrVersion &&
            verifyCheckpointQrToken(tenantSecret, cp.id, cp.qrVersion, payload);
          return { checkpoint: cp, isSignatureValid: sigValid };
        }
      }

      const cp = await tx.checkpoint.findFirst({
        where: { tenantId, qrPayloadToken: payload, isActive: true, deletedAt: null },
      });
      return { checkpoint: cp, isSignatureValid: Boolean(cp) };
    });
  }

  async listLogs(filters: {
    siteId?: string;
    shiftId?: string;
    guardId?: string;
    status?: PatrolVerificationStatus;
    page?: number;
    limit?: number;
  }) {
    const tenantId = this.tenantContext.requireTenantId();
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.min(100, Math.max(1, filters.limit ?? 50));
    const skip = (page - 1) * limit;

    const where: Prisma.PatrolLogWhereInput = {
      tenantId,
      ...(filters.siteId ? { siteId: filters.siteId } : {}),
      ...(filters.shiftId ? { shiftId: filters.shiftId } : {}),
      ...(filters.guardId ? { guardId: filters.guardId } : {}),
      ...(filters.status ? { verificationStatus: filters.status } : {}),
    };

    const [rows, total] = await this.prisma.withTenantTransaction((tx) =>
      Promise.all([
        tx.patrolLog.findMany({
          where,
          orderBy: { serverReceivedAt: 'desc' },
          skip,
          take: limit,
          include: {
            checkpoint: { select: { id: true, code: true, title: true, zone: true } },
            guard: { select: { id: true, fullName: true, employeeCode: true } },
            shift: { select: { id: true, title: true, jalaliDate: true } },
          },
        }),
        tx.patrolLog.count({ where }),
      ]),
    );

    // Serialize BigInt uptime fields cleanly to JSON numbers
    const data = rows.map((r) => ({
      ...r,
      deviceUptimeMs: r.deviceUptimeMs !== null ? Number(r.deviceUptimeMs) : null,
      batchSyncedUptimeMs: r.batchSyncedUptimeMs !== null ? Number(r.batchSyncedUptimeMs) : null,
    }));

    return { data, meta: { page, limit, total } };
  }

  async getComplianceReport(filters: { fromJalali?: string; toJalali?: string; siteId?: string }) {
    const tenantId = this.tenantContext.requireTenantId();

    return this.prisma.withTenantTransaction(async (tx) => {
      const shiftWhere: Prisma.ShiftWhereInput = {
        tenantId,
        deletedAt: null,
        ...(filters.siteId ? { siteId: filters.siteId } : {}),
        ...(filters.fromJalali || filters.toJalali
          ? {
              jalaliDate: {
                ...(filters.fromJalali ? { gte: filters.fromJalali } : {}),
                ...(filters.toJalali ? { lte: filters.toJalali } : {}),
              },
            }
          : {}),
      };

      const shifts = await tx.shift.findMany({
        where: shiftWhere,
        include: {
          route: { include: { _count: { select: { routeCheckpoints: true } } } },
        },
      });

      const shiftIds = shifts.map((s) => s.id);
      const totalExpectedScans = shifts.reduce(
        (sum, s) => sum + s.expectedRounds * s.route._count.routeCheckpoints,
        0,
      );

      const [verifiedScans, flaggedScans, rejectedScans] =
        shiftIds.length > 0
          ? await Promise.all([
              tx.patrolLog.count({
                where: {
                  tenantId,
                  shiftId: { in: shiftIds },
                  verificationStatus: PatrolVerificationStatus.VERIFIED,
                },
              }),
              tx.patrolLog.count({
                where: {
                  tenantId,
                  shiftId: { in: shiftIds },
                  verificationStatus: PatrolVerificationStatus.FLAGGED,
                },
              }),
              tx.patrolLog.count({
                where: {
                  tenantId,
                  shiftId: { in: shiftIds },
                  verificationStatus: PatrolVerificationStatus.REJECTED,
                },
              }),
            ])
          : [0, 0, 0];

      const missedCheckpoints = Math.max(0, totalExpectedScans - (verifiedScans + flaggedScans));
      const compliancePercentage =
        totalExpectedScans > 0
          ? Math.min(100, Math.round((verifiedScans / totalExpectedScans) * 10000) / 100)
          : 100;

      return {
        shiftCount: shifts.length,
        totalExpectedScans,
        verifiedScans,
        flaggedScans,
        rejectedScans,
        missedCheckpoints,
        compliancePercentage,
      };
    });
  }
}
