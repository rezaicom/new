import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { ALLOWED_FLOOR_PLAN_MIMES, saveTenantUpload } from '../../common/storage/upload.util';
import { CreateFloorPlanDto } from './dto/floor-plan.dto';

@Injectable()
export class FloorPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async listBySite(siteId: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const plans = await this.prisma.withTenantTransaction((tx) =>
      tx.floorPlan.findMany({
        where: { tenantId, siteId, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        include: {
          checkpoints: {
            where: { deletedAt: null },
            select: { id: true, code: true, title: true, floorX: true, floorY: true, zone: true },
          },
        },
      }),
    );
    return { data: plans };
  }

  async upload(siteId: string, file: Express.Multer.File | undefined, dto: CreateFloorPlanDto) {
    if (!file || !file.buffer) {
      throw new BadRequestException('Floor plan file (PNG/JPG/SVG/PDF) is required.');
    }

    const tenantId = this.tenantContext.requireTenantId();

    const site = await this.prisma.withTenantTransaction((tx) =>
      tx.site.findFirst({ where: { id: siteId, tenantId, deletedAt: null } }),
    );
    if (!site) throw new NotFoundException('Site not found.');

    const saved = await saveTenantUpload({
      tenantId,
      category: 'floor-plans',
      mimeType: file.mimetype,
      buffer: file.buffer,
      allowedMimes: ALLOWED_FLOOR_PLAN_MIMES,
    });

    const floorPlan = await this.prisma.withTenantTransaction((tx) =>
      tx.floorPlan.create({
        data: {
          tenantId,
          siteId,
          name: dto.name,
          buildingName: dto.buildingName ?? null,
          floorLabel: dto.floorLabel ?? null,
          sortOrder: dto.sortOrder ?? 0,
          imageUrl: saved.publicUrl,
          originalMimeType: file.mimetype,
          imageWidthPx: dto.imageWidthPx ?? 1600,
          imageHeightPx: dto.imageHeightPx ?? 900,
          scaleMetersPerPixel: dto.scaleMetersPerPixel ?? null,
        },
      }),
    );

    await this.audit.log({
      action: 'floor_plan.uploaded',
      resourceType: 'FloorPlan',
      resourceId: floorPlan.id,
      newValues: { siteId, name: floorPlan.name, mimeType: file.mimetype },
    });

    return floorPlan;
  }

  async softDelete(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const res = await this.prisma.withTenantTransaction((tx) =>
      tx.floorPlan.updateMany({
        where: { id, tenantId, deletedAt: null },
        data: { isActive: false, deletedAt: new Date() },
      }),
    );
    if (res.count === 0) throw new NotFoundException('Floor plan not found.');
    await this.audit.log({ action: 'floor_plan.deleted', resourceType: 'FloorPlan', resourceId: id });
    return { deleted: true };
  }
}
