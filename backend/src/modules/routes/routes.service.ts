import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { CreateRouteDto, UpdateRouteDto } from './dto/route.dto';

@Injectable()
export class RoutesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async list(siteId?: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const routes = await this.prisma.withTenantTransaction((tx) =>
      tx.route.findMany({
        where: { tenantId, deletedAt: null, ...(siteId ? { siteId } : {}) },
        orderBy: { createdAt: 'desc' },
        include: {
          site: { select: { id: true, name: true, code: true } },
          routeCheckpoints: {
            orderBy: { sequenceOrder: 'asc' },
            include: {
              checkpoint: {
                select: {
                  id: true,
                  code: true,
                  title: true,
                  zone: true,
                  latitude: true,
                  longitude: true,
                  floorPlanId: true,
                  floorX: true,
                  floorY: true,
                },
              },
            },
          },
        },
      }),
    );
    return { data: routes };
  }

  async create(dto: CreateRouteDto) {
    const tenantId = this.tenantContext.requireTenantId();

    const route = await this.prisma.withTenantTransaction(async (tx) => {
      const site = await tx.site.findFirst({ where: { id: dto.siteId, tenantId, deletedAt: null } });
      if (!site) throw new NotFoundException('Site not found.');

      const created = await tx.route.create({
        data: {
          tenantId,
          siteId: dto.siteId,
          name: dto.name,
          description: dto.description ?? null,
          isOrdered: dto.isOrdered ?? true,
          estimatedDurationMinutes: dto.estimatedDurationMinutes ?? 30,
        },
      });

      if (dto.checkpoints && dto.checkpoints.length > 0) {
        await tx.routeCheckpoint.createMany({
          data: dto.checkpoints.map((item) => ({
            tenantId,
            routeId: created.id,
            checkpointId: item.checkpointId,
            sequenceOrder: item.sequenceOrder,
            minDwellSeconds: item.minDwellSeconds ?? 0,
            maxGapMinutes: item.maxGapMinutes ?? null,
            isMandatory: item.isMandatory ?? true,
          })),
        });
      }

      return tx.route.findUnique({
        where: { id: created.id },
        include: { routeCheckpoints: { orderBy: { sequenceOrder: 'asc' } } },
      });
    });

    await this.audit.log({
      action: 'route.created',
      resourceType: 'Route',
      resourceId: route?.id,
      newValues: { name: dto.name, isOrdered: dto.isOrdered ?? true },
    });
    return route;
  }

  async update(id: string, dto: UpdateRouteDto) {
    const tenantId = this.tenantContext.requireTenantId();

    const updated = await this.prisma.withTenantTransaction(async (tx) => {
      const existing = await tx.route.findFirst({ where: { id, tenantId, deletedAt: null } });
      if (!existing) throw new NotFoundException('Route not found.');

      await tx.route.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
          isOrdered: dto.isOrdered,
          estimatedDurationMinutes: dto.estimatedDurationMinutes,
          isActive: dto.isActive,
        },
      });

      if (dto.checkpoints) {
        await tx.routeCheckpoint.deleteMany({ where: { routeId: id, tenantId } });
        if (dto.checkpoints.length > 0) {
          await tx.routeCheckpoint.createMany({
            data: dto.checkpoints.map((item) => ({
              tenantId,
              routeId: id,
              checkpointId: item.checkpointId,
              sequenceOrder: item.sequenceOrder,
              minDwellSeconds: item.minDwellSeconds ?? 0,
              maxGapMinutes: item.maxGapMinutes ?? null,
              isMandatory: item.isMandatory ?? true,
            })),
          });
        }
      }

      return tx.route.findUnique({
        where: { id },
        include: { routeCheckpoints: { orderBy: { sequenceOrder: 'asc' } } },
      });
    });

    await this.audit.log({ action: 'route.updated', resourceType: 'Route', resourceId: id });
    return updated;
  }

  async softDelete(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const res = await this.prisma.withTenantTransaction((tx) =>
      tx.route.updateMany({
        where: { id, tenantId, deletedAt: null },
        data: { isActive: false, deletedAt: new Date() },
      }),
    );
    if (res.count === 0) throw new NotFoundException('Route not found.');
    await this.audit.log({ action: 'route.deleted', resourceType: 'Route', resourceId: id });
    return { deleted: true };
  }
}
