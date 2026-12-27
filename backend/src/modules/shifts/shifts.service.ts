import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ShiftStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { CreateShiftDto, UpdateShiftDto } from './dto/shift.dto';

@Injectable()
export class ShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async list(filters: { siteId?: string; guardId?: string; jalaliDate?: string; status?: ShiftStatus }) {
    const tenantId = this.tenantContext.requireTenantId();
    const shifts = await this.prisma.withTenantTransaction((tx) =>
      tx.shift.findMany({
        where: {
          tenantId,
          deletedAt: null,
          ...(filters.siteId ? { siteId: filters.siteId } : {}),
          ...(filters.guardId ? { assignedGuardId: filters.guardId } : {}),
          ...(filters.jalaliDate ? { jalaliDate: filters.jalaliDate } : {}),
          ...(filters.status ? { status: filters.status } : {}),
        },
        orderBy: { startsAt: 'desc' },
        include: {
          site: { select: { id: true, name: true, code: true } },
          route: { select: { id: true, name: true, isOrdered: true } },
          assignedGuard: { select: { id: true, fullName: true, employeeCode: true } },
        },
      }),
    );
    return { data: shifts };
  }

  /**
   * Returns the active (or upcoming within grace window) shift and ordered route checkpoints
   * for the authenticated guard so the PWA can cache everything in IndexedDB for offline tours.
   */
  async getActiveForGuard() {
    const tenantId = this.tenantContext.requireTenantId();
    const guardId = this.tenantContext.requireUserId();
    const now = new Date();

    const shift = await this.prisma.withTenantTransaction((tx) =>
      tx.shift.findFirst({
        where: {
          tenantId,
          assignedGuardId: guardId,
          deletedAt: null,
          status: { in: [ShiftStatus.ACTIVE, ShiftStatus.SCHEDULED] },
          endsAt: { gte: now },
        },
        orderBy: { startsAt: 'asc' },
        include: {
          site: true,
          route: {
            include: {
              routeCheckpoints: {
                orderBy: { sequenceOrder: 'asc' },
                include: {
                  checkpoint: {
                    include: {
                      floorPlan: {
                        select: { id: true, name: true, floorLabel: true, imageUrl: true },
                      },
                    },
                  },
                },
              },
            },
          },
          patrolLogs: {
            orderBy: { deviceScannedAt: 'desc' },
            take: 50,
            select: {
              id: true,
              checkpointId: true,
              verificationStatus: true,
              deviceScannedAt: true,
              roundNumber: true,
            },
          },
        },
      }),
    );

    if (!shift) {
      return {
        serverTimeUtc: now.toISOString(),
        serverEpochMs: now.getTime(),
        shift: null,
        checkpoints: [],
      };
    }

    return {
      serverTimeUtc: now.toISOString(),
      serverEpochMs: now.getTime(),
      shift: {
        id: shift.id,
        title: shift.title,
        jalaliDate: shift.jalaliDate,
        startsAt: shift.startsAt,
        endsAt: shift.endsAt,
        gracePeriodMinutes: shift.gracePeriodMinutes,
        expectedRounds: shift.expectedRounds,
        status: shift.status,
        site: shift.site,
        route: {
          id: shift.route.id,
          name: shift.route.name,
          isOrdered: shift.route.isOrdered,
        },
        recentLogs: shift.patrolLogs,
      },
      checkpoints: shift.route.routeCheckpoints.map((rc) => ({
        sequenceOrder: rc.sequenceOrder,
        minDwellSeconds: rc.minDwellSeconds,
        isMandatory: rc.isMandatory,
        ...rc.checkpoint,
      })),
    };
  }

  async create(dto: CreateShiftDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (endsAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestException('Shift endsAt must be strictly after startsAt.');
    }

    const tenantId = this.tenantContext.requireTenantId();
    const created = await this.prisma.withTenantTransaction((tx) =>
      tx.shift.create({
        data: {
          tenantId,
          siteId: dto.siteId,
          routeId: dto.routeId,
          assignedGuardId: dto.assignedGuardId ?? null,
          title: dto.title,
          jalaliDate: dto.jalaliDate,
          startsAt,
          endsAt,
          recurrenceRule: dto.recurrenceRule ?? null,
          gracePeriodMinutes: dto.gracePeriodMinutes ?? 10,
          missedAlertThresholdMinutes: dto.missedAlertThresholdMinutes ?? 15,
          expectedRounds: dto.expectedRounds ?? 1,
          notes: dto.notes ?? null,
        },
      }),
    );

    await this.audit.log({
      action: 'shift.created',
      resourceType: 'Shift',
      resourceId: created.id,
      newValues: { jalaliDate: created.jalaliDate, assignedGuardId: created.assignedGuardId },
    });
    return created;
  }

  async update(id: string, dto: UpdateShiftDto) {
    const tenantId = this.tenantContext.requireTenantId();
    const existing = await this.prisma.withTenantTransaction((tx) =>
      tx.shift.findFirst({ where: { id, tenantId, deletedAt: null } }),
    );
    if (!existing) throw new NotFoundException('Shift not found.');

    const updated = await this.prisma.withTenantTransaction((tx) =>
      tx.shift.update({
        where: { id },
        data: {
          assignedGuardId: dto.assignedGuardId,
          title: dto.title,
          status: dto.status,
          gracePeriodMinutes: dto.gracePeriodMinutes,
          missedAlertThresholdMinutes: dto.missedAlertThresholdMinutes,
          expectedRounds: dto.expectedRounds,
          notes: dto.notes,
        },
      }),
    );

    await this.audit.log({
      action: 'shift.updated',
      resourceType: 'Shift',
      resourceId: id,
      newValues: dto as Record<string, unknown>,
    });
    return updated;
  }

  async softDelete(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const res = await this.prisma.withTenantTransaction((tx) =>
      tx.shift.updateMany({
        where: { id, tenantId, deletedAt: null },
        data: { status: ShiftStatus.CANCELLED, deletedAt: new Date() },
      }),
    );
    if (res.count === 0) throw new NotFoundException('Shift not found.');
    await this.audit.log({ action: 'shift.deleted', resourceType: 'Shift', resourceId: id });
    return { deleted: true };
  }
}
