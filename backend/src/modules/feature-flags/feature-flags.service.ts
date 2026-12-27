import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { UpsertFeatureFlagDto } from './dto/feature-flag.dto';

@Injectable()
export class FeatureFlagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Resolves merged global defaults (`tenant_id IS NULL`) overridden by tenant-specific flags.
   */
  async resolveAll() {
    const ctx = this.tenantContext.getContext();
    const tenantId = ctx?.tenantId ?? null;

    const rows = await this.prisma.withTenantTransaction((tx) =>
      tx.featureFlag.findMany({
        where: tenantId
          ? { OR: [{ tenantId: null }, { tenantId }] }
          : { tenantId: null },
        orderBy: { flagKey: 'asc' },
      }),
    );

    const resolved: Record<
      string,
      { isEnabled: boolean; rolloutPercentage: number; config: unknown; scope: 'global' | 'tenant' }
    > = {};

    for (const row of rows.filter((r) => r.tenantId === null)) {
      resolved[row.flagKey] = {
        isEnabled: row.isEnabled,
        rolloutPercentage: row.rolloutPercentage,
        config: row.configJson,
        scope: 'global',
      };
    }

    for (const row of rows.filter((r) => r.tenantId !== null)) {
      resolved[row.flagKey] = {
        isEnabled: row.isEnabled,
        rolloutPercentage: row.rolloutPercentage,
        config: row.configJson,
        scope: 'tenant',
      };
    }

    return resolved;
  }

  async upsert(dto: UpsertFeatureFlagDto) {
    const ctx = this.tenantContext.getContext();
    const isGlobal = Boolean(dto.global) || ctx?.isSuperAdmin;

    if (dto.global && !ctx?.isSuperAdmin) {
      throw new ForbiddenException('Only SUPER_ADMIN can modify global feature flags.');
    }

    const targetTenantId = isGlobal ? null : this.tenantContext.requireTenantId();

    const flag = await this.prisma.withTenantTransaction(async (tx) => {
      const existing = await tx.featureFlag.findFirst({
        where: { tenantId: targetTenantId, flagKey: dto.flagKey },
      });

      if (existing) {
        return tx.featureFlag.update({
          where: { id: existing.id },
          data: {
            isEnabled: dto.isEnabled,
            rolloutPercentage: dto.rolloutPercentage ?? existing.rolloutPercentage,
            configJson: (dto.configJson ?? existing.configJson) as Prisma.InputJsonValue,
            description: dto.description ?? existing.description,
          },
        });
      }

      return tx.featureFlag.create({
        data: {
          tenantId: targetTenantId,
          flagKey: dto.flagKey,
          isEnabled: dto.isEnabled,
          rolloutPercentage: dto.rolloutPercentage ?? 100,
          configJson: (dto.configJson ?? {}) as Prisma.InputJsonValue,
          description: dto.description ?? null,
        },
      });
    });

    await this.audit.log({
      action: 'feature_flag.upserted',
      resourceType: 'FeatureFlag',
      resourceId: flag.id,
      tenantIdOverride: targetTenantId,
      newValues: { flagKey: flag.flagKey, isEnabled: flag.isEnabled },
    });
    return flag;
  }
}
