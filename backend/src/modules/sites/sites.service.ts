import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { LicenseService } from '../subscriptions/license.service';
import { CreateSiteDto, UpdateSiteDto } from './dto/site.dto';

@Injectable()
export class SitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly licenseService: LicenseService,
    private readonly audit: AuditService,
  ) {}

  async list(page = 1, limit = 50) {
    const tenantId = this.tenantContext.requireTenantId();
    const skip = (Math.max(1, page) - 1) * Math.min(100, limit);
    const take = Math.min(100, Math.max(1, limit));

    const [data, total] = await this.prisma.withTenantTransaction((tx) =>
      Promise.all([
        tx.site.findMany({
          where: { tenantId, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          skip,
          take,
          include: { _count: { select: { checkpoints: true, floorPlans: true } } },
        }),
        tx.site.count({ where: { tenantId, deletedAt: null } }),
      ]),
    );

    return { data, meta: { page, limit: take, total } };
  }

  async getById(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const site = await this.prisma.withTenantTransaction((tx) =>
      tx.site.findFirst({
        where: { id, tenantId, deletedAt: null },
        include: {
          floorPlans: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } },
          checkpoints: { where: { deletedAt: null }, orderBy: { code: 'asc' } },
        },
      }),
    );
    if (!site) throw new NotFoundException('Site not found.');
    return site;
  }

  async create(dto: CreateSiteDto) {
    const tenantId = this.tenantContext.requireTenantId();
    await this.licenseService.assertCanAddSite(tenantId);

    try {
      const site = await this.prisma.withTenantTransaction((tx) =>
        tx.site.create({
          data: {
            tenantId,
            name: dto.name,
            code: dto.code.trim().toUpperCase(),
            address: dto.address ?? null,
            latitude: dto.latitude ?? null,
            longitude: dto.longitude ?? null,
            defaultGeofenceMeter: dto.defaultGeofenceMeter ?? 35,
            timezone: dto.timezone ?? 'Asia/Tehran',
          },
        }),
      );

      await this.audit.log({
        action: 'site.created',
        resourceType: 'Site',
        resourceId: site.id,
        newValues: { code: site.code, name: site.name },
      });
      return site;
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        throw new ConflictException(`Site code "${dto.code}" already exists in this tenant.`);
      }
      throw err;
    }
  }

  async update(id: string, dto: UpdateSiteDto) {
    const tenantId = this.tenantContext.requireTenantId();
    const existing = await this.prisma.withTenantTransaction((tx) =>
      tx.site.findFirst({ where: { id, tenantId, deletedAt: null } }),
    );
    if (!existing) throw new NotFoundException('Site not found.');

    const updated = await this.prisma.withTenantTransaction((tx) =>
      tx.site.update({
        where: { id },
        data: {
          name: dto.name,
          address: dto.address,
          latitude: dto.latitude,
          longitude: dto.longitude,
          defaultGeofenceMeter: dto.defaultGeofenceMeter,
          isActive: dto.isActive,
        },
      }),
    );

    await this.audit.log({
      action: 'site.updated',
      resourceType: 'Site',
      resourceId: id,
      newValues: dto as Record<string, unknown>,
    });
    return updated;
  }

  async softDelete(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const res = await this.prisma.withTenantTransaction((tx) =>
      tx.site.updateMany({
        where: { id, tenantId, deletedAt: null },
        data: { isActive: false, deletedAt: new Date() },
      }),
    );
    if (res.count === 0) throw new NotFoundException('Site not found.');

    await this.audit.log({ action: 'site.deleted', resourceType: 'Site', resourceId: id });
    return { deleted: true };
  }
}
