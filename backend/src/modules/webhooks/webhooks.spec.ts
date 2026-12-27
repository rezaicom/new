import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import * as crypto from 'crypto';
import { WebhookDeliveryStatus, WebhookEvent } from '@prisma/client';
import { signWebhookPayload } from './webhook.events';
import { WebhooksService } from './webhooks.service';
import { encryptSecret } from '../../common/crypto/crypto.util';
import { TenantContextService } from '../../common/tenant/tenant-context.service';

describe('Webhook HMAC-SHA256 Signing & Delivery Worker', () => {
  it('signs webhook payload deterministically with X-Parto-Signature format', () => {
    const secret = 'whsec_test_123456';
    const rawBody = JSON.stringify({ event: 'sos.triggered', id: 'deliv-1' });
    const ts = 1798392000;
    const header = signWebhookPayload(secret, rawBody, ts);

    const expectedMac = crypto
      .createHmac('sha256', secret)
      .update(`${ts}.${rawBody}`)
      .digest('hex');

    assert.equal(header, `t=${ts},v1=${expectedMac}`);
  });

  it('delivers signed HTTP POST and updates webhook_deliveries to DELIVERED', async () => {
    const plainSecret = 'whsec_live_secret_xyz';
    let capturedHeaders: Record<string, string> = {};
    let savedDeliveryStatus: WebhookDeliveryStatus | null = null;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      capturedHeaders = (init?.headers as Record<string, string>) ?? {};
      return new Response('{"received":true}', { status: 200 });
    }) as typeof fetch;

    try {
      const fakePrisma = {
        withTenantTransaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            webhookDelivery: {
              update: async ({ data }: { data: { status: WebhookDeliveryStatus } }) => {
                savedDeliveryStatus = data.status;
                return data;
              },
            },
            webhook: {
              update: async () => ({}),
            },
          }),
      };

      const service = new WebhooksService(
        fakePrisma as never,
        new TenantContextService(),
        { log: async () => undefined } as never,
      );

      await service.processDeliveryJob({
        attemptsMade: 0,
        data: {
          deliveryId: 'deliv-uuid-1',
          webhookId: 'hook-uuid-1',
          tenantId: 'tenant-1',
          eventType: WebhookEvent.SOS_TRIGGERED,
          targetUrl: 'https://hooks.example.ir/parto',
          signingSecretEnc: encryptSecret(plainSecret),
          customHeaders: { 'X-Org-Channel': 'soc' },
          timeoutMs: 5000,
          maxRetries: 3,
          envelope: {
            id: 'deliv-uuid-1',
            event: 'sos.triggered',
            tenantId: 'tenant-1',
            occurredAtUtc: '2026-12-27T12:00:00.000Z',
            data: { severity: 'CRITICAL' },
          },
        },
      } as never);

      assert.equal(savedDeliveryStatus, WebhookDeliveryStatus.DELIVERED);
      assert.equal(capturedHeaders['X-Parto-Event'], 'sos.triggered');
      assert.equal(capturedHeaders['X-Parto-Delivery'], 'deliv-uuid-1');
      assert.equal(capturedHeaders['X-Org-Channel'], 'soc');
      assert.match(capturedHeaders['X-Parto-Signature'], /^t=\d+,v1=[0-9a-f]{64}$/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
