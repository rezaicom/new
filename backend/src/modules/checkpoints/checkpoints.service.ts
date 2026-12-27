import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { CheckpointType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { decryptSecret } from '../../common/crypto/crypto.util';
import { signCheckpointQrToken } from '../../common/anti-fraud/anti-fraud.engine';
import { LicenseService } from '../subscriptions/license.service';
import {
  CreateCheckpointDto,
  PinCheckpointFloorDto,
  UpdateCheckpointDto,
} from './dto/checkpoint.dto';

@Injectable()
export class CheckpointsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly licenseService: LicenseService,
    private readonly audit: AuditService,
  ) {}

  async list(filters: { siteId?: string; floorPlanId?: string }) {
    const tenantId = this.tenantContext.requireTenantId();
    const checkpoints = await this.prisma.withTenantTransaction((tx) =>
      tx.checkpoint.findMany({
        where: {
          tenantId,
          deletedAt: null,
          ...(filters.siteId ? { siteId: filters.siteId } : {}),
          ...(filters.floorPlanId ? { floorPlanId: filters.floorPlanId } : {}),
        },
        orderBy: { code: 'asc' },
        include: {
          site: { select: { id: true, name: true, code: true } },
          floorPlan: { select: { id: true, name: true, floorLabel: true } },
        },
      }),
    );
    return { data: checkpoints };
  }

  async create(dto: CreateCheckpointDto) {
    const tenantId = this.tenantContext.requireTenantId();
    await this.licenseService.assertCanAddCheckpoint(tenantId);

    const checkpointId = crypto.randomUUID();
    const normalizedCode = dto.code.trim().toUpperCase();

    try {
      const created = await this.prisma.withTenantTransaction(async (tx) => {
        const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
        if (!tenant) throw new NotFoundException('Tenant not found.');

        const site = await tx.site.findFirst({
          where: { id: dto.siteId, tenantId, deletedAt: null },
        });
        if (!site) throw new NotFoundException('Site not found.');

        const tenantSecret = decryptSecret(tenant.qrSigningKeyEnc);
        const qrPayloadToken = signCheckpointQrToken(tenantSecret, checkpointId, 1);
        const barcodeValue = `PG-${site.code}-${normalizedCode}`.slice(0, 64);

        return tx.checkpoint.create({
          data: {
            id: checkpointId,
            tenantId,
            siteId: dto.siteId,
            floorPlanId: dto.floorPlanId ?? null,
            code: normalizedCode,
            title: dto.title,
            description: dto.description ?? null,
            zone: dto.zone ?? null,
            checkpointType: dto.checkpointType ?? CheckpointType.OUTDOOR,
            latitude: dto.latitude ?? null,
            longitude: dto.longitude ?? null,
            geofenceRadiusMeters: dto.geofenceRadiusMeters ?? site.defaultGeofenceMeter,
            floorX: dto.floorX ?? null,
            floorY: dto.floorY ?? null,
            nfcUid: dto.nfcUid?.trim().toUpperCase() ?? null,
            qrPayloadToken,
            barcodeValue,
            qrVersion: 1,
            requireNfc: dto.requireNfc ?? false,
            requireQrOrBarcode: dto.requireQrOrBarcode ?? true,
            requireGeofence: dto.requireGeofence ?? true,
            requireLivePhoto: dto.requireLivePhoto ?? false,
            blockMockLocation: dto.blockMockLocation ?? true,
          },
        });
      });

      await this.audit.log({
        action: 'checkpoint.created',
        resourceType: 'Checkpoint',
        resourceId: created.id,
        newValues: { code: created.code, title: created.title, siteId: created.siteId },
      });
      return created;
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        throw new ConflictException(
          'Checkpoint code, NFC UID, or barcode already exists in this tenant.',
        );
      }
      throw err;
    }
  }

  async update(id: string, dto: UpdateCheckpointDto) {
    const tenantId = this.tenantContext.requireTenantId();
    const existing = await this.prisma.withTenantTransaction((tx) =>
      tx.checkpoint.findFirst({ where: { id, tenantId, deletedAt: null } }),
    );
    if (!existing) throw new NotFoundException('Checkpoint not found.');

    const updated = await this.prisma.withTenantTransaction((tx) =>
      tx.checkpoint.update({
        where: { id },
        data: {
          title: dto.title,
          description: dto.description,
          zone: dto.zone,
          checkpointType: dto.checkpointType,
          latitude: dto.latitude,
          longitude: dto.longitude,
          geofenceRadiusMeters: dto.geofenceRadiusMeters,
          nfcUid: dto.nfcUid?.trim().toUpperCase(),
          requireNfc: dto.requireNfc,
          requireGeofence: dto.requireGeofence,
          requireLivePhoto: dto.requireLivePhoto,
          blockMockLocation: dto.blockMockLocation,
          isActive: dto.isActive,
        },
      }),
    );

    await this.audit.log({
      action: 'checkpoint.updated',
      resourceType: 'Checkpoint',
      resourceId: id,
      newValues: dto as Record<string, unknown>,
    });
    return updated;
  }

  async pinToFloorPlan(id: string, dto: PinCheckpointFloorDto) {
    const tenantId = this.tenantContext.requireTenantId();
    const updated = await this.prisma.withTenantTransaction(async (tx) => {
      const cp = await tx.checkpoint.findFirst({ where: { id, tenantId, deletedAt: null } });
      if (!cp) throw new NotFoundException('Checkpoint not found.');

      const fp = await tx.floorPlan.findFirst({
        where: { id: dto.floorPlanId, tenantId, deletedAt: null },
      });
      if (!fp) throw new NotFoundException('Floor plan not found.');

      return tx.checkpoint.update({
        where: { id },
        data: {
          floorPlanId: dto.floorPlanId,
          floorX: dto.floorX,
          floorY: dto.floorY,
          checkpointType: cp.latitude !== null ? CheckpointType.HYBRID : CheckpointType.INDOOR,
        },
      });
    });

    await this.audit.log({
      action: 'checkpoint.floor_pinned',
      resourceType: 'Checkpoint',
      resourceId: id,
      newValues: { floorPlanId: dto.floorPlanId, floorX: dto.floorX, floorY: dto.floorY },
    });
    return updated;
  }

  async rotateQrToken(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const updated = await this.prisma.withTenantTransaction(async (tx) => {
      const [tenant, cp] = await Promise.all([
        tx.tenant.findUnique({ where: { id: tenantId } }),
        tx.checkpoint.findFirst({ where: { id, tenantId, deletedAt: null } }),
      ]);
      if (!tenant || !cp) throw new NotFoundException('Checkpoint not found.');

      const nextVersion = cp.qrVersion + 1;
      const tenantSecret = decryptSecret(tenant.qrSigningKeyEnc);
      const qrPayloadToken = signCheckpointQrToken(tenantSecret, cp.id, nextVersion);

      return tx.checkpoint.update({
        where: { id },
        data: { qrVersion: nextVersion, qrPayloadToken },
      });
    });

    await this.audit.log({
      action: 'checkpoint.qr_rotated',
      resourceType: 'Checkpoint',
      resourceId: id,
      newValues: { qrVersion: updated.qrVersion },
    });
    return updated;
  }

  async softDelete(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const res = await this.prisma.withTenantTransaction((tx) =>
      tx.checkpoint.updateMany({
        where: { id, tenantId, deletedAt: null },
        data: { isActive: false, deletedAt: new Date() },
      }),
    );
    if (res.count === 0) throw new NotFoundException('Checkpoint not found.');
    await this.audit.log({ action: 'checkpoint.deleted', resourceType: 'Checkpoint', resourceId: id });
    return { deleted: true };
  }
}
