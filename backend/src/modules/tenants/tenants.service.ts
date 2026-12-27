import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SubscriptionProvider, SubscriptionStatus, TenantStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { encryptSecret, generateHexSecret } from '../../common/crypto/crypto.util';
import { CreateTenantDto, UpdateTenantDto } from './dto/tenant.dto';

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  async listAll() {
    const tenants = await this.prisma.withTenantTransaction((tx) =>
      tx.tenant.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          legalName: true,
          slug: true,
          status: true,
          defaultLocale: true,
          timezone: true,
          antiFraudPolicyJson: true,
          createdAt: true,
        },
      }),
    );
    return { data: tenants };
  }

  async getCurrent() {
    const tenantId = this.tenantContext.requireTenantId();
    const tenant = await this.prisma.withTenantTransaction((tx) =>
      tx.tenant.findUnique({
        where: { id: tenantId },
        select: {
          id: true,
          name: true,
          legalName: true,
          slug: true,
          logoUrl: true,
          status: true,
          defaultLocale: true,
          timezone: true,
          antiFraudPolicyJson: true,
          settingsJson: true,
          createdAt: true,
        },
      }),
    );
    if (!tenant) throw new NotFoundException('Tenant not found.');
    return tenant;
  }

  async create(dto: CreateTenantDto) {
    const qrSigningKeyEnc = encryptSecret(generateHexSecret(32));
    const now = new Date();
    const trialEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    try {
      const created = await this.prisma.withTenantTransaction(async (tx) => {
        const tenant = await tx.tenant.create({
          data: {
            name: dto.name,
            legalName: dto.legalName ?? null,
            slug: dto.slug.toLowerCase(),
            status: TenantStatus.TRIAL,
            timezone: dto.timezone ?? 'Asia/Tehran',
            defaultLocale: dto.defaultLocale ?? 'fa',
            qrSigningKeyEnc,
            antiFraudPolicyJson: (dto.antiFraudPolicyJson ?? {
              defaultGeofenceRadiusMeters: 35,
              blockMockLocation: true,
              maxAllowedClockSkewSeconds: 120,
            }) as Prisma.InputJsonValue,
          },
          select: {
            id: true,
            name: true,
            legalName: true,
            slug: true,
            status: true,
            timezone: true,
            defaultLocale: true,
            createdAt: true,
          },
        });

        await tx.subscription.create({
          data: {
            tenantId: tenant.id,
            planCode: 'TRIAL_14D',
            planName: 'دوره آزمایشی ۱۴ روزه',
            provider: SubscriptionProvider.MANUAL,
            status: SubscriptionStatus.TRIAL,
            maxGuards: 10,
            maxCheckpoints: 50,
            maxSites: 3,
            maxStorageMb: 2048,
            startsAt: now,
            expiresAt: trialEnd,
          },
        });

        return tenant;
      });

      await this.audit.log({
        action: 'tenant.created',
        resourceType: 'Tenant',
        resourceId: created.id,
        tenantIdOverride: created.id,
        newValues: { slug: created.slug, name: created.name },
      });

      return created;
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        throw new ConflictException(`Tenant slug "${dto.slug}" is already taken.`);
      }
      throw err;
    }
  }

  async updateCurrent(dto: UpdateTenantDto) {
    const tenantId = this.tenantContext.requireTenantId();
    const updated = await this.prisma.withTenantTransaction((tx) =>
      tx.tenant.update({
        where: { id: tenantId },
        data: {
          name: dto.name,
          legalName: dto.legalName,
          antiFraudPolicyJson: dto.antiFraudPolicyJson as Prisma.InputJsonValue | undefined,
          settingsJson: dto.settingsJson as Prisma.InputJsonValue | undefined,
        },
        select: {
          id: true,
          name: true,
          legalName: true,
          slug: true,
          status: true,
          antiFraudPolicyJson: true,
          settingsJson: true,
          updatedAt: true,
        },
      }),
    );

    await this.audit.log({
      action: 'tenant.updated',
      resourceType: 'Tenant',
      resourceId: tenantId,
      newValues: dto as Record<string, unknown>,
    });

    return updated;
  }

  async updateById(id: string, dto: UpdateTenantDto) {
    const updated = await this.prisma.withTenantTransaction((tx) =>
      tx.tenant.update({
        where: { id },
        data: {
          name: dto.name,
          legalName: dto.legalName,
          status: dto.status,
          antiFraudPolicyJson: dto.antiFraudPolicyJson as Prisma.InputJsonValue | undefined,
          settingsJson: dto.settingsJson as Prisma.InputJsonValue | undefined,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          updatedAt: true,
        },
      }),
    );

    await this.audit.log({
      action: 'tenant.admin_updated',
      resourceType: 'Tenant',
      resourceId: id,
      tenantIdOverride: id,
      newValues: dto as Record<string, unknown>,
    });

    return updated;
  }
}
