import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { verifyPassword, sha256Hex } from '../../common/crypto/crypto.util';
import { LoginDto, RefreshTokenDto, CreateApiKeyDto } from './dto/auth.dto';

const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async login(dto: LoginDto) {
    const identifier = dto.identifier.trim();
    const ctx = this.tenantContext.getContext();

    // Super Admin lookup when tenantSlug is omitted; tenant-scoped lookup otherwise
    const user = await this.prisma.withTenantTransaction(
      async (tx) => {
        if (!dto.tenantSlug) {
          return tx.user.findFirst({
            where: {
              tenantId: null,
              role: UserRole.SUPER_ADMIN,
              deletedAt: null,
              OR: [{ email: identifier }, { phone: identifier }],
            },
            include: { tenant: true },
          });
        }

        const tenant = await tx.tenant.findUnique({
          where: { slug: dto.tenantSlug.trim().toLowerCase() },
        });
        if (!tenant || tenant.deletedAt) {
          return null;
        }
        if (tenant.status === 'SUSPENDED' || tenant.status === 'CANCELLED') {
          throw new ForbiddenException('Organization account is suspended.');
        }

        return tx.user.findFirst({
          where: {
            tenantId: tenant.id,
            deletedAt: null,
            OR: [{ email: identifier }, { phone: identifier }],
          },
          include: { tenant: true },
        });
      },
      { isSuperAdmin: true, tenantId: null },
    );

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    const passwordValid = await verifyPassword(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    const tokens = await this.issueTokenPair({
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      deviceId: dto.deviceId,
      ipAddress: ctx?.ipAddress,
      userAgent: ctx?.userAgent,
    });

    await this.prisma.withTenantTransaction(
      (tx) =>
        tx.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        }),
      { tenantId: user.tenantId, isSuperAdmin: user.role === UserRole.SUPER_ADMIN },
    );

    await this.audit.log({
      action: 'auth.login',
      resourceType: 'User',
      resourceId: user.id,
      tenantIdOverride: user.tenantId,
      newValues: { role: user.role, deviceId: dto.deviceId ?? null },
    });

    return {
      ...tokens,
      user: {
        id: user.id,
        tenantId: user.tenantId,
        tenantSlug: user.tenant?.slug ?? null,
        role: user.role,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
      },
    };
  }

  /**
   * Rotates a refresh token: revokes the presented token and issues a brand-new pair.
   * Detects reuse of already-revoked tokens and revokes all user sessions as defense-in-depth.
   */
  async refresh(dto: RefreshTokenDto) {
    const tokenHash = sha256Hex(dto.refreshToken);
    const ctx = this.tenantContext.getContext();

    const stored = await this.prisma.withTenantTransaction(
      (tx) =>
        tx.refreshToken.findUnique({
          where: { tokenHash },
          include: { user: true },
        }),
      { isSuperAdmin: true, tenantId: null },
    );

    if (!stored || !stored.user.isActive || stored.user.deletedAt) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    if (stored.revokedAt) {
      // Possible token theft / replay — revoke all active refresh tokens for this user
      await this.prisma.withTenantTransaction(
        (tx) =>
          tx.refreshToken.updateMany({
            where: { userId: stored.userId, revokedAt: null },
            data: { revokedAt: new Date() },
          }),
        { isSuperAdmin: true, tenantId: null },
      );
      throw new UnauthorizedException('Refresh token reuse detected. All sessions revoked.');
    }

    if (stored.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Refresh token expired.');
    }

    // Revoke old refresh token
    await this.prisma.withTenantTransaction(
      (tx) =>
        tx.refreshToken.update({
          where: { id: stored.id },
          data: { revokedAt: new Date() },
        }),
      { isSuperAdmin: true, tenantId: null },
    );

    const tokens = await this.issueTokenPair({
      userId: stored.user.id,
      tenantId: stored.user.tenantId,
      role: stored.user.role,
      deviceId: stored.deviceId ?? undefined,
      ipAddress: ctx?.ipAddress,
      userAgent: ctx?.userAgent,
    });

    return {
      ...tokens,
      user: {
        id: stored.user.id,
        tenantId: stored.user.tenantId,
        role: stored.user.role,
        fullName: stored.user.fullName,
      },
    };
  }

  async logout(refreshToken: string) {
    const tokenHash = sha256Hex(refreshToken);
    await this.prisma.withTenantTransaction(
      (tx) =>
        tx.refreshToken.updateMany({
          where: { tokenHash, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      { isSuperAdmin: true, tenantId: null },
    );
    return { loggedOut: true };
  }

  async getMe() {
    const ctx = this.tenantContext.getContext();
    if (!ctx?.userId) {
      return {
        apiKeyId: ctx?.apiKeyId,
        tenantId: ctx?.tenantId,
        role: ctx?.role,
        scopes: ctx?.apiKeyScopes ?? [],
      };
    }

    const user = await this.prisma.withTenantTransaction((tx) =>
      tx.user.findUnique({
        where: { id: ctx.userId },
        select: {
          id: true,
          tenantId: true,
          role: true,
          fullName: true,
          email: true,
          phone: true,
          employeeCode: true,
          avatarUrl: true,
          isActive: true,
          lastLoginAt: true,
        },
      }),
    );

    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  async listApiKeys() {
    const tenantId = this.tenantContext.requireTenantId();
    const keys = await this.prisma.withTenantTransaction((tx) =>
      tx.apiKey.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          keyPrefix: true,
          scopes: true,
          rateLimitPm: true,
          isActive: true,
          lastUsedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      }),
    );
    return { data: keys };
  }

  async createApiKey(dto: CreateApiKeyDto) {
    const tenantId = this.tenantContext.requireTenantId();
    const ctx = this.tenantContext.getContext();
    const prefix = process.env.API_KEY_PREFIX ?? 'pg_live_';
    const rawSecret = `${prefix}${crypto.randomBytes(24).toString('base64url')}`;
    const keyPrefix = rawSecret.slice(0, 16);
    const keyHash = sha256Hex(rawSecret);

    const created = await this.prisma.withTenantTransaction((tx) =>
      tx.apiKey.create({
        data: {
          tenantId,
          createdById: ctx?.userId ?? null,
          name: dto.name,
          keyPrefix,
          keyHash,
          scopes: dto.scopes && dto.scopes.length > 0 ? dto.scopes : ['*'],
          rateLimitPm: dto.rateLimitPm ?? 120,
          expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        },
        select: {
          id: true,
          name: true,
          keyPrefix: true,
          scopes: true,
          rateLimitPm: true,
          expiresAt: true,
          createdAt: true,
        },
      }),
    );

    await this.audit.log({
      action: 'api_key.created',
      resourceType: 'ApiKey',
      resourceId: created.id,
      newValues: { name: created.name, scopes: created.scopes },
    });

    // Plaintext API key is returned ONCE upon creation
    return { ...created, plainKey: rawSecret };
  }

  async revokeApiKey(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const updated = await this.prisma.withTenantTransaction((tx) =>
      tx.apiKey.updateMany({
        where: { id, tenantId },
        data: { isActive: false },
      }),
    );
    if (updated.count === 0) throw new NotFoundException('API key not found.');

    await this.audit.log({
      action: 'api_key.revoked',
      resourceType: 'ApiKey',
      resourceId: id,
    });
    return { revoked: true };
  }

  private async issueTokenPair(params: {
    userId: string;
    tenantId: string | null;
    role: UserRole;
    deviceId?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const accessSecret =
      process.env.JWT_ACCESS_SECRET ?? 'replace_with_min_32_char_random_hex_access_secret';

    const accessToken = await this.jwtService.signAsync(
      {
        sub: params.userId,
        tenantId: params.tenantId,
        role: params.role,
        type: 'access',
      },
      { secret: accessSecret, expiresIn: ACCESS_TTL_SECONDS },
    );

    const rawRefreshToken = `pgrt_${crypto.randomBytes(36).toString('base64url')}`;
    const tokenHash = sha256Hex(rawRefreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

    await this.prisma.withTenantTransaction(
      (tx) =>
        tx.refreshToken.create({
          data: {
            userId: params.userId,
            tenantId: params.tenantId,
            tokenHash,
            deviceId: params.deviceId ?? null,
            ipAddress: params.ipAddress ?? null,
            userAgent: params.userAgent ?? null,
            expiresAt,
          },
        }),
      { tenantId: params.tenantId, isSuperAdmin: params.role === UserRole.SUPER_ADMIN },
    );

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresInSeconds: ACCESS_TTL_SECONDS,
    };
  }
}
