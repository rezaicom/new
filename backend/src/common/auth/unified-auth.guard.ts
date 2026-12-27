import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../tenant/tenant-context.service';
import { IS_PUBLIC_KEY, REQUIRED_SCOPES_KEY } from '../tenant/auth.decorators';
import { sha256Hex } from '../crypto/crypto.util';

export interface JwtAccessPayload {
  sub: string;
  tenantId: string | null;
  role: UserRole;
  type: 'access';
}

/**
 * Global Unified Auth Guard supporting:
 *   1. `@Public()` routes
 *   2. JWT Bearer tokens (`Authorization: Bearer <token>`)
 *   3. Scoped Tenant API Keys (`X-API-Key: pg_live_...`)
 *
 * Binds verified identity directly into `TenantContextService` (`AsyncLocalStorage`)
 * so every downstream `PrismaService.withTenantTransaction()` enforces PostgreSQL RLS.
 */
@Injectable()
export class UnifiedAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers['authorization'] as string | undefined;
    const apiKeyHeader = req.headers['x-api-key'] as string | undefined;

    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      return this.authenticateJwt(token, req);
    }

    if (apiKeyHeader) {
      const requiredScopes =
        this.reflector.getAllAndOverride<string[]>(REQUIRED_SCOPES_KEY, [
          context.getHandler(),
          context.getClass(),
        ]) ?? [];
      return this.authenticateApiKey(apiKeyHeader.trim(), requiredScopes, req);
    }

    throw new UnauthorizedException('Authentication required (Bearer JWT or X-API-Key).');
  }

  private async authenticateJwt(token: string, req: Record<string, unknown>): Promise<boolean> {
    try {
      const secret =
        process.env.JWT_ACCESS_SECRET ?? 'replace_with_min_32_char_random_hex_access_secret';
      const payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, { secret });
      if (payload.type !== 'access' || !payload.sub || !payload.role) {
        throw new UnauthorizedException('Invalid access token payload.');
      }

      const isSuperAdmin = payload.role === UserRole.SUPER_ADMIN;
      if (!isSuperAdmin && !payload.tenantId) {
        throw new UnauthorizedException('Tenant-scoped token is missing tenantId.');
      }

      const authCtx = {
        tenantId: payload.tenantId,
        userId: payload.sub,
        role: payload.role,
        isSuperAdmin,
      };
      this.tenantContext.setAuthContext(authCtx);
      req.partoAuth = this.tenantContext.getContext();
      return true;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Invalid or expired access token.');
    }
  }

  private async authenticateApiKey(
    rawKey: string,
    requiredScopes: string[],
    req: Record<string, unknown>,
  ): Promise<boolean> {
    const keyHash = sha256Hex(rawKey);
    const apiKey = await this.prisma.withTenantTransaction(
      (tx) =>
        tx.apiKey.findUnique({
          where: { keyHash },
          include: { tenant: { select: { id: true, status: true } } },
        }),
      { isSuperAdmin: true, tenantId: null },
    );

    if (!apiKey || !apiKey.isActive) {
      throw new UnauthorizedException('Invalid or inactive API key.');
    }
    if (apiKey.expiresAt && apiKey.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('API key has expired.');
    }
    if (apiKey.tenant.status === 'SUSPENDED' || apiKey.tenant.status === 'CANCELLED') {
      throw new ForbiddenException('Organization account is suspended.');
    }

    // Scope check (wildcard `*` grants all tenant scopes)
    if (requiredScopes.length > 0 && !apiKey.scopes.includes('*')) {
      const missing = requiredScopes.filter((s) => !apiKey.scopes.includes(s));
      if (missing.length > 0) {
        throw new ForbiddenException(`API key lacks required scope(s): ${missing.join(', ')}`);
      }
    }

    // Update lastUsedAt asynchronously (non-blocking)
    this.prisma
      .withTenantTransaction(
        (tx) =>
          tx.apiKey.update({
            where: { id: apiKey.id },
            data: { lastUsedAt: new Date() },
          }),
        { tenantId: apiKey.tenantId, isSuperAdmin: false },
      )
      .catch(() => undefined);

    this.tenantContext.setAuthContext({
      tenantId: apiKey.tenantId,
      apiKeyId: apiKey.id,
      apiKeyScopes: apiKey.scopes,
      role: UserRole.ORG_ADMIN,
      isSuperAdmin: false,
    });
    req.partoAuth = this.tenantContext.getContext();
    return true;
  }
}
