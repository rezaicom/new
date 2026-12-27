import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';

@ApiTags('Reports & Audit Logs')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @Get()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPER_ADMIN)
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'resourceType', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiOperation({ summary: 'Query immutable tenant audit trail (RLS-enforced)' })
  async list(
    @Query('action') action?: string,
    @Query('resourceType') resourceType?: string,
    @Query('limit') limit?: string,
  ) {
    const ctx = this.tenantContext.getContext();
    const take = Math.min(200, Math.max(1, limit ? Number(limit) : 50));

    const data = await this.prisma.withTenantTransaction((tx) =>
      tx.auditLog.findMany({
        where: {
          ...(ctx?.isSuperAdmin ? {} : { tenantId: this.tenantContext.requireTenantId() }),
          ...(action ? { action } : {}),
          ...(resourceType ? { resourceType } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take,
        include: {
          actorUser: { select: { id: true, fullName: true, role: true } },
        },
      }),
    );

    return { data };
  }
}
