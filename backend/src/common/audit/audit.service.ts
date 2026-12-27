import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../tenant/tenant-context.service';

export interface AuditRecordInput {
  action: string;
  resourceType: string;
  resourceId?: string;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  tenantIdOverride?: string | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async log(input: AuditRecordInput): Promise<void> {
    const ctx = this.tenantContext.getContext();
    const tenantId =
      input.tenantIdOverride !== undefined ? input.tenantIdOverride : (ctx?.tenantId ?? null);

    try {
      await this.prisma.withTenantTransaction(
        async (tx) => {
          await tx.auditLog.create({
            data: {
              tenantId,
              actorUserId: ctx?.userId ?? null,
              actorApiKeyId: ctx?.apiKeyId ?? null,
              actorRole: ctx?.role ?? null,
              action: input.action,
              resourceType: input.resourceType,
              resourceId: input.resourceId ?? null,
              ipAddress: ctx?.ipAddress ?? null,
              userAgent: ctx?.userAgent ?? null,
              requestId: ctx?.requestId ?? null,
              oldValuesJson: (input.oldValues ?? undefined) as Prisma.InputJsonValue | undefined,
              newValuesJson: (input.newValues ?? undefined) as Prisma.InputJsonValue | undefined,
            },
          });
        },
        {
          tenantId,
          isSuperAdmin: ctx?.isSuperAdmin || tenantId === null,
        },
      );
    } catch (err) {
      this.logger.error(`Failed to write audit log [${input.action}]: ${(err as Error).message}`);
    }
  }
}
