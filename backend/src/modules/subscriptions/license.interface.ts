import { SubscriptionProvider, SubscriptionStatus } from '@prisma/client';

export interface TenantLicenseQuota {
  planCode: string;
  planName: string;
  provider: SubscriptionProvider;
  status: SubscriptionStatus;
  expiresAt: Date;
  limits: {
    maxGuards: number;
    maxCheckpoints: number;
    maxSites: number;
    maxStorageMb: number;
  };
  usage: {
    guards: number;
    checkpoints: number;
    sites: number;
  };
}

export interface MarketReceiptPayload {
  provider: 'CAFE_BAZAAR' | 'MYKET';
  packageName: string;
  sku: string;
  purchaseToken: string;
  orderId?: string;
}

export interface MarketVerificationResult {
  valid: boolean;
  externalOrderId: string;
  startsAt: Date;
  expiresAt: Date;
  autoRenew: boolean;
  rawResponse: Record<string, unknown>;
}

/**
 * Clean abstraction for Cafe Bazaar (Poolakey) and Myket receipt verifiers.
 * Allows plugging in live market API credentials in Phase 3/5 without modifying core domain code.
 */
export interface IMarketReceiptVerifier {
  readonly provider: 'CAFE_BAZAAR' | 'MYKET';
  verifySubscriptionReceipt(payload: MarketReceiptPayload): Promise<MarketVerificationResult>;
}

export interface ILicenseService {
  getCurrentLicense(tenantId: string): Promise<TenantLicenseQuota>;
  assertCanAddGuard(tenantId: string): Promise<void>;
  assertCanAddCheckpoint(tenantId: string): Promise<void>;
  assertCanAddSite(tenantId: string): Promise<void>;
}
