import { AsyncLocalStorage } from 'async_hooks';
import { Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';

export interface TenantRequestContext {
  tenantId: string | null;
  userId?: string;
  apiKeyId?: string;
  role?: UserRole;
  isSuperAdmin: boolean;
  requestId: string;
}

@Injectable()
export class TenantContextService {
  private readonly storage = new AsyncLocalStorage<TenantRequestContext>();

  run<T>(context: TenantRequestContext, callback: () => T): T {
    return this.storage.run(context, callback);
  }

  getContext(): TenantRequestContext | undefined {
    return this.storage.getStore();
  }

  requireTenantId(): string {
    const ctx = this.storage.getStore();
    if (!ctx?.tenantId) {
      throw new Error('Tenant context is missing for a strictly tenant-scoped operation.');
    }
    return ctx.tenantId;
  }

  isSuperAdmin(): boolean {
    return Boolean(this.storage.getStore()?.isSuperAdmin);
  }
}
