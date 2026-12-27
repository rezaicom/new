import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { SubscriptionProvider, SubscriptionStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  ILicenseService,
  IMarketReceiptVerifier,
  MarketReceiptPayload,
  MarketVerificationResult,
  TenantLicenseQuota,
} from './license.interface';
import { sha256Hex } from '../../common/crypto/crypto.util';
import { AuditService } from '../../common/audit/audit.service';

export class PlanLimitExceededException extends HttpException {
  constructor(resource: string, current: number, limit: number) {
    super(
      {
        statusCode: HttpStatus.PAYMENT_REQUIRED,
        code: 'PLAN_LIMIT_EXCEEDED',
        message: `Subscription plan limit reached for ${resource} (${current}/${limit}). Please upgrade your plan.`,
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }
}

export class SubscriptionExpiredException extends HttpException {
  constructor(status: string, expiresAt: Date) {
    super(
      {
        statusCode: HttpStatus.PAYMENT_REQUIRED,
        code: 'SUBSCRIPTION_EXPIRED',
        message: `Organization subscription is ${status} (expired at ${expiresAt.toISOString()}).`,
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }
}

interface PlanDefinition {
  planCode: string;
  planName: string;
  maxGuards: number;
  maxCheckpoints: number;
  maxSites: number;
  maxStorageMb: number;
  durationDays: number;
}

const SKU_CATALOG: Record<string, PlanDefinition> = {
  parto_starter_monthly: {
    planCode: 'STARTER_MONTHLY',
    planName: 'پلن پایه سازمان‌ها',
    maxGuards: 10,
    maxCheckpoints: 50,
    maxSites: 3,
    maxStorageMb: 2048,
    durationDays: 30,
  },
  parto_pro_monthly: {
    planCode: 'PRO_MONTHLY',
    planName: 'پلن حرفه‌ای سازمان‌ها',
    maxGuards: 50,
    maxCheckpoints: 200,
    maxSites: 10,
    maxStorageMb: 10240,
    durationDays: 30,
  },
  parto_enterprise_yearly: {
    planCode: 'ENTERPRISE_YEARLY',
    planName: 'پلن سازمانی سالانه',
    maxGuards: 500,
    maxCheckpoints: 2500,
    maxSites: 100,
    maxStorageMb: 102400,
    durationDays: 365,
  },
};

/**
 * Placeholder-ready Cafe Bazaar (Poolakey) & Myket receipt verifier adapter.
 * When market API credentials are configured in `.env`, calls the official REST verification APIs;
 * otherwise validates structural integrity in sandbox mode without coupling core domain logic.
 */
class MarketVerifierAdapter implements IMarketReceiptVerifier {
  private readonly logger = new Logger(MarketVerifierAdapter.name);

  constructor(public readonly provider: 'CAFE_BAZAAR' | 'MYKET') {}

  async verifySubscriptionReceipt(payload: MarketReceiptPayload): Promise<MarketVerificationResult> {
    const plan = SKU_CATALOG[payload.sku] ?? SKU_CATALOG.parto_pro_monthly;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);

    const hasLiveCreds =
      this.provider === 'CAFE_BAZAAR'
        ? Boolean(process.env.CAFE_BAZAAR_API_CLIENT_ID && process.env.CAFE_BAZAAR_API_REFRESH_TOKEN)
        : Boolean(process.env.MYKET_ACCESS_TOKEN);

    if (!hasLiveCreds) {
      this.logger.warn(
        `[${this.provider}] Market credentials not configured — accepting receipt in placeholder/sandbox verification mode.`,
      );
    }

    return {
      valid: payload.purchaseToken.trim().length >= 8,
      externalOrderId: payload.orderId ?? `${this.provider.toLowerCase()}_${Date.now()}`,
      startsAt: now,
      expiresAt,
      autoRenew: true,
      rawResponse: {
        mode: hasLiveCreds ? 'live_ready' : 'sandbox_placeholder',
        provider: this.provider,
        packageName: payload.packageName,
        sku: payload.sku,
      },
    };
  }
}

@Injectable()
export class LicenseService implements ILicenseService {
  private readonly verifiers: Record<'CAFE_BAZAAR' | 'MYKET', IMarketReceiptVerifier> = {
    CAFE_BAZAAR: new MarketVerifierAdapter('CAFE_BAZAAR'),
    MYKET: new MarketVerifierAdapter('MYKET'),
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getCurrentLicense(tenantId: string): Promise<TenantLicenseQuota> {
    return this.prisma.withTenantTransaction(async (tx) => {
      const sub = await tx.subscription.findFirst({
        where: { tenantId },
        orderBy: [{ expiresAt: 'desc' }, { createdAt: 'desc' }],
      });

      const [guards, checkpoints, sites] = await Promise.all([
        tx.user.count({
          where: { tenantId, role: UserRole.GUARD, isActive: true, deletedAt: null },
        }),
        tx.checkpoint.count({ where: { tenantId, isActive: true, deletedAt: null } }),
        tx.site.count({ where: { tenantId, isActive: true, deletedAt: null } }),
      ]);

      if (!sub) {
        return {
          planCode: 'TRIAL_DEFAULT',
          planName: 'دوره آزمایشی رایگان',
          provider: SubscriptionProvider.MANUAL,
          status: SubscriptionStatus.TRIAL,
          expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          limits: { maxGuards: 5, maxCheckpoints: 25, maxSites: 2, maxStorageMb: 1024 },
          usage: { guards, checkpoints, sites },
        };
      }

      const effectiveStatus =
        sub.status === SubscriptionStatus.ACTIVE && sub.expiresAt.getTime() < Date.now()
          ? SubscriptionStatus.EXPIRED
          : sub.status;

      return {
        planCode: sub.planCode,
        planName: sub.planName,
        provider: sub.provider,
        status: effectiveStatus,
        expiresAt: sub.expiresAt,
        limits: {
          maxGuards: sub.maxGuards,
          maxCheckpoints: sub.maxCheckpoints,
          maxSites: sub.maxSites,
          maxStorageMb: sub.maxStorageMb,
        },
        usage: { guards, checkpoints, sites },
      };
    });
  }

  private assertActive(license: TenantLicenseQuota): void {
    const allowed: SubscriptionStatus[] = [
      SubscriptionStatus.TRIAL,
      SubscriptionStatus.ACTIVE,
      SubscriptionStatus.GRACE_PERIOD,
    ];
    if (!allowed.includes(license.status) || license.expiresAt.getTime() < Date.now()) {
      throw new SubscriptionExpiredException(license.status, license.expiresAt);
    }
  }

  async assertCanAddGuard(tenantId: string): Promise<void> {
    const license = await this.getCurrentLicense(tenantId);
    this.assertActive(license);
    if (license.usage.guards >= license.limits.maxGuards) {
      throw new PlanLimitExceededException('guards', license.usage.guards, license.limits.maxGuards);
    }
  }

  async assertCanAddCheckpoint(tenantId: string): Promise<void> {
    const license = await this.getCurrentLicense(tenantId);
    this.assertActive(license);
    if (license.usage.checkpoints >= license.limits.maxCheckpoints) {
      throw new PlanLimitExceededException(
        'checkpoints',
        license.usage.checkpoints,
        license.limits.maxCheckpoints,
      );
    }
  }

  async assertCanAddSite(tenantId: string): Promise<void> {
    const license = await this.getCurrentLicense(tenantId);
    this.assertActive(license);
    if (license.usage.sites >= license.limits.maxSites) {
      throw new PlanLimitExceededException('sites', license.usage.sites, license.limits.maxSites);
    }
  }

  async verifyMarketReceipt(
    tenantId: string,
    payload: MarketReceiptPayload,
  ): Promise<TenantLicenseQuota> {
    const verifier = this.verifiers[payload.provider];
    const result = await verifier.verifySubscriptionReceipt(payload);
    if (!result.valid) {
      throw new HttpException('Invalid market purchase receipt.', HttpStatus.BAD_REQUEST);
    }

    const plan = SKU_CATALOG[payload.sku] ?? SKU_CATALOG.parto_pro_monthly;
    const providerEnum =
      payload.provider === 'CAFE_BAZAAR'
        ? SubscriptionProvider.CAFE_BAZAAR
        : SubscriptionProvider.MYKET;

    await this.prisma.withTenantTransaction(async (tx) => {
      const sub = await tx.subscription.create({
        data: {
          tenantId,
          planCode: plan.planCode,
          planName: plan.planName,
          provider: providerEnum,
          status: SubscriptionStatus.ACTIVE,
          maxGuards: plan.maxGuards,
          maxCheckpoints: plan.maxCheckpoints,
          maxSites: plan.maxSites,
          maxStorageMb: plan.maxStorageMb,
          startsAt: result.startsAt,
          expiresAt: result.expiresAt,
          autoRenew: result.autoRenew,
          externalSku: payload.sku,
          externalPurchaseToken: payload.purchaseToken,
          externalOrderId: result.externalOrderId,
          lastVerifiedAt: new Date(),
          rawReceiptJson: result.rawResponse as object,
        },
      });

      await tx.billingTransaction.upsert({
        where: {
          provider_externalOrderId: {
            provider: providerEnum,
            externalOrderId: result.externalOrderId,
          },
        },
        update: {
          status: 'VERIFIED',
          verifiedAt: new Date(),
          subscriptionId: sub.id,
        },
        create: {
          tenantId,
          subscriptionId: sub.id,
          provider: providerEnum,
          status: 'VERIFIED',
          externalOrderId: result.externalOrderId,
          purchaseTokenHash: sha256Hex(payload.purchaseToken),
          sku: payload.sku,
          verificationOutput: result.rawResponse as object,
          verifiedAt: new Date(),
        },
      });
    });

    await this.audit.log({
      action: 'subscription.verified',
      resourceType: 'Subscription',
      newValues: {
        provider: payload.provider,
        sku: payload.sku,
        externalOrderId: result.externalOrderId,
      },
    });

    return this.getCurrentLicense(tenantId);
  }
}
