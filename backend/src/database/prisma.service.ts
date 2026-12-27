import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { TenantContextService } from '../common/tenant/tenant-context.service';

export type TenantTransactionClient = Prisma.TransactionClient;

/**
 * RLS-Aware PrismaService.
 * Every tenant-scoped database operation MUST execute through `withTenantTransaction`
 * so PostgreSQL transaction-local settings (`app.current_tenant_id`, `app.is_super_admin`)
 * activate Row-Level Security (RLS) policies on the `parto_app` role.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(private readonly tenantContext: TenantContextService) {
    super({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }

  async onModuleInit(): Promise<void> {
    if (process.env.SKIP_DB_CONNECT === 'true') {
      this.logger.warn('SKIP_DB_CONNECT=true — skipping immediate Prisma connection.');
      return;
    }
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Executes a callback inside a PostgreSQL transaction with RLS session variables
   * strictly bound to the current AsyncLocalStorage TenantRequestContext.
   */
  async withTenantTransaction<T>(
    callback: (tx: TenantTransactionClient) => Promise<T>,
    override?: { tenantId?: string | null; isSuperAdmin?: boolean },
  ): Promise<T> {
    const ctx = this.tenantContext.getContext();
    const isSuperAdmin = override?.isSuperAdmin ?? ctx?.isSuperAdmin ?? false;
    const tenantId = override?.tenantId !== undefined ? override.tenantId : (ctx?.tenantId ?? null);

    if (!isSuperAdmin && !tenantId) {
      throw new Error('Refusing DB transaction without tenantId or Super Admin privilege.');
    }

    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.is_super_admin', ${isSuperAdmin ? 'true' : 'false'}, true)`;
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId ?? ''}, true)`;
      return callback(tx);
    });
  }
}
