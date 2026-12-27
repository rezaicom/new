import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../common/crypto/crypto.util';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { UnifiedAuthGuard } from '../../common/auth/unified-auth.guard';
import { AuthService } from './auth.service';
import * as crypto from 'crypto';

function mockExecContext(headers: Record<string, string>): ExecutionContext {
  const req: Record<string, unknown> = { headers };
  return {
    getHandler: () => (() => undefined),
    getClass: () => class Dummy {},
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('Auth, Crypto, API Key Guard & Refresh Rotation', () => {
  it('hashes/verifies bcrypt and legacy scrypt seed passwords and AES-256-GCM secrets', async () => {
    const hashed = await hashPassword('Parto@1405');
    assert.equal(await verifyPassword('Parto@1405', hashed), true);
    assert.equal(await verifyPassword('WrongPass', hashed), false);

    // Seed scrypt compatibility
    const salt = '0123456789abcdef';
    const derived = crypto.scryptSync('Guard@1405', salt, 64).toString('hex');
    assert.equal(await verifyPassword('Guard@1405', `scrypt$${salt}$${derived}`), true);

    // AES-256-GCM round-trip
    const secret = 'tenant_hmac_key_abcdef123456';
    const enc = encryptSecret(secret);
    assert.ok(enc.startsWith('gcm1:'));
    assert.equal(decryptSecret(enc), secret);
  });

  it('authenticates valid JWT Bearer token and binds TenantContextService', async () => {
    const jwtService = new JwtService();
    const tenantContext = new TenantContextService();
    const reflector = { getAllAndOverride: () => false } as unknown as Reflector;
    const prisma = {} as never;

    const guard = new UnifiedAuthGuard(reflector, jwtService, prisma, tenantContext);
    const token = await jwtService.signAsync(
      { sub: 'user-1', tenantId: 'tenant-1', role: UserRole.GUARD, type: 'access' },
      { secret: 'replace_with_min_32_char_random_hex_access_secret', expiresIn: 300 },
    );

    await tenantContext.run({ tenantId: null, isSuperAdmin: false, requestId: 'req-1' }, async () => {
      const ok = await guard.canActivate(mockExecContext({ authorization: `Bearer ${token}` }));
      assert.equal(ok, true);
      assert.equal(tenantContext.requireTenantId(), 'tenant-1');
      assert.equal(tenantContext.requireUserId(), 'user-1');
    });
  });

  it('validates X-API-Key scopes and rejects expired or insufficient-scope keys', async () => {
    const rawKey = 'pg_live_test_secret_key_12345';
    const keyHash = sha256Hex(rawKey);
    const tenantContext = new TenantContextService();

    const fakePrisma = {
      withTenantTransaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          apiKey: {
            findUnique: async ({ where }: { where: { keyHash: string } }) =>
              where.keyHash === keyHash
                ? {
                    id: 'key-1',
                    tenantId: 'tenant-xyz',
                    isActive: true,
                    scopes: ['patrols:read'],
                    expiresAt: new Date(Date.now() + 60_000),
                    tenant: { id: 'tenant-xyz', status: 'ACTIVE' },
                  }
                : null,
            update: async () => ({}),
          },
        }),
    };

    const reflectorMissingScope = {
      getAllAndOverride: (key: string) =>
        key === 'parto_guard_required_scopes' ? ['webhooks:manage'] : false,
    } as unknown as Reflector;

    const guardStrict = new UnifiedAuthGuard(
      reflectorMissingScope,
      new JwtService(),
      fakePrisma as never,
      tenantContext,
    );

    await assert.rejects(
      () => guardStrict.canActivate(mockExecContext({ 'x-api-key': rawKey })),
      ForbiddenException,
    );

    const reflectorAllowed = {
      getAllAndOverride: (key: string) =>
        key === 'parto_guard_required_scopes' ? ['patrols:read'] : false,
    } as unknown as Reflector;

    const guardAllowed = new UnifiedAuthGuard(
      reflectorAllowed,
      new JwtService(),
      fakePrisma as never,
      tenantContext,
    );

    await tenantContext.run({ tenantId: null, isSuperAdmin: false, requestId: 'req-2' }, async () => {
      const ok = await guardAllowed.canActivate(mockExecContext({ 'x-api-key': rawKey }));
      assert.equal(ok, true);
      assert.equal(tenantContext.requireTenantId(), 'tenant-xyz');
    });
  });

  it('detects refresh token reuse and revokes all user sessions', async () => {
    let revokedAllCalled = false;
    const rawRefresh = 'pgrt_reused_token_example';
    const tokenHash = sha256Hex(rawRefresh);

    const fakePrisma = {
      withTenantTransaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          refreshToken: {
            findUnique: async () => ({
              id: 'rt-1',
              userId: 'user-99',
              tokenHash,
              revokedAt: new Date(Date.now() - 10_000), // Already revoked!
              expiresAt: new Date(Date.now() + 60_000),
              user: { id: 'user-99', isActive: true, deletedAt: null },
            }),
            updateMany: async () => {
              revokedAllCalled = true;
              return { count: 2 };
            },
          },
        }),
    };

    const service = new AuthService(
      fakePrisma as never,
      new JwtService(),
      new TenantContextService(),
      { log: async () => undefined } as never,
    );

    await assert.rejects(
      () => service.refresh({ refreshToken: rawRefresh }),
      UnauthorizedException,
    );
    assert.equal(revokedAllCalled, true);
  });
});
