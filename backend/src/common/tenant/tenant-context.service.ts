import { AsyncLocalStorage } from 'async_hooks';
import { Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';

export interface TenantRequestContext {
  tenantId: string | null;
  userId?: string;
  apiKeyId?: string;
  apiKeyScopes?: string[];
  role?: UserRole;
  isSuperAdmin: boolean;
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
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

  /**
   * Mutates the current request-scoped AsyncLocalStorage object in place so Guards
   * (running inside TenantContextMiddleware's async context) safely propagate
   * authenticated tenant/user info to all downstream services & PrismaService.
   */
  setAuthContext(partial: Partial<TenantRequestContext>): void {
    const store = this.storage.getStore();
    if (store) {
      Object.assign(store, partial);
    } else {
      this.storage.enterWith({
        tenantId: null,
        isSuperAdmin: false,
        requestId: 'unbound',
        ...partial,
      });
    }
  }

  requireTenantId(): string {
    const ctx = this.storage.getStore();
    if (!ctx?.tenantId) {
      throw new Error('Tenant context is missing for a strictly tenant-scoped operation.');
    }
    return ctx.tenantId;
  }

  requireUserId(): string {
    const ctx = this.storage.getStore();
    if (!ctx?.userId) {
      throw new Error('Authenticated user context is missing.');
    }
    return ctx.userId;
  }

  isSuperAdmin(): boolean {
    return Boolean(this.storage.getStore()?.isSuperAdmin);
  }
}
