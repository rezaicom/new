import { Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, WebhookDeliveryStatus, WebhookEvent } from '@prisma/client';
import { Job, Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import { decryptSecret, encryptSecret, generateHexSecret } from '../../common/crypto/crypto.util';
import { OutboundWebhookEnvelope, signWebhookPayload, WEBHOOK_EVENT_NAMES } from './webhook.events';
import { CreateWebhookDto, UpdateWebhookDto } from './dto/webhook.dto';

export interface WebhookJobData {
  deliveryId: string;
  webhookId: string;
  tenantId: string;
  eventType: WebhookEvent;
  targetUrl: string;
  signingSecretEnc: string;
  customHeaders: Record<string, string>;
  timeoutMs: number;
  maxRetries: number;
  envelope: OutboundWebhookEnvelope;
}

const WEBHOOK_QUEUE_NAME = 'parto-guard-webhooks';

@Injectable()
export class WebhooksService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WebhooksService.name);
  private redisConnection: IORedis | null = null;
  private queue: Queue<WebhookJobData> | null = null;
  private worker: Worker<WebhookJobData> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    if (process.env.DISABLE_WORKERS === 'true' || process.env.NODE_ENV === 'test') {
      this.logger.log('DISABLE_WORKERS=true — skipping BullMQ Redis worker startup.');
      return;
    }

    const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379/0';
    try {
      this.redisConnection = new IORedis(redisUrl, {
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
        lazyConnect: true,
      });
      this.redisConnection.on('error', (err) => {
        this.logger.warn(`Redis webhook connection warning: ${err.message}`);
      });

      this.queue = new Queue<WebhookJobData>(WEBHOOK_QUEUE_NAME, {
        connection: this.redisConnection as unknown as never,
      });

      this.worker = new Worker<WebhookJobData>(
        WEBHOOK_QUEUE_NAME,
        async (job) => this.processDeliveryJob(job),
        {
          connection: this.redisConnection.duplicate({ maxRetriesPerRequest: null }) as unknown as never,
          concurrency: 5,
        },
      );

      this.worker.on('failed', (job, err) => {
        this.logger.warn(
          `Webhook job ${job?.id} attempt ${job?.attemptsMade} failed: ${err.message}`,
        );
      });
    } catch (err) {
      this.logger.warn(`BullMQ webhook engine unavailable: ${(err as Error).message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    this.redisConnection?.disconnect();
  }

  async list() {
    const tenantId = this.tenantContext.requireTenantId();
    const hooks = await this.prisma.withTenantTransaction((tx) =>
      tx.webhook.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          targetUrl: true,
          subscribedEvents: true,
          customHeadersJson: true,
          isActive: true,
          maxRetries: true,
          timeoutMs: true,
          consecutiveFailures: true,
          lastTriggeredAt: true,
          createdAt: true,
        },
      }),
    );
    return { data: hooks };
  }

  async create(dto: CreateWebhookDto) {
    const tenantId = this.tenantContext.requireTenantId();
    const plainSecret = `whsec_${generateHexSecret(24)}`;
    const signingSecretEnc = encryptSecret(plainSecret);

    const created = await this.prisma.withTenantTransaction((tx) =>
      tx.webhook.create({
        data: {
          tenantId,
          name: dto.name,
          targetUrl: dto.targetUrl,
          signingSecretEnc,
          subscribedEvents: dto.subscribedEvents,
          customHeadersJson: (dto.customHeaders ?? {}) as Prisma.InputJsonValue,
          maxRetries: dto.maxRetries ?? Number(process.env.WEBHOOK_MAX_RETRIES ?? 5),
          timeoutMs: dto.timeoutMs ?? Number(process.env.WEBHOOK_DEFAULT_TIMEOUT_MS ?? 8000),
        },
        select: {
          id: true,
          name: true,
          targetUrl: true,
          subscribedEvents: true,
          isActive: true,
          maxRetries: true,
          timeoutMs: true,
          createdAt: true,
        },
      }),
    );

    await this.audit.log({
      action: 'webhook.created',
      resourceType: 'Webhook',
      resourceId: created.id,
      newValues: { name: created.name, targetUrl: created.targetUrl },
    });

    // Return signingSecret once so the integrating client can verify X-Parto-Signature
    return { ...created, signingSecret: plainSecret };
  }

  async update(id: string, dto: UpdateWebhookDto) {
    const tenantId = this.tenantContext.requireTenantId();
    const existing = await this.prisma.withTenantTransaction((tx) =>
      tx.webhook.findFirst({ where: { id, tenantId } }),
    );
    if (!existing) throw new NotFoundException('Webhook not found.');

    const updated = await this.prisma.withTenantTransaction((tx) =>
      tx.webhook.update({
        where: { id },
        data: {
          name: dto.name,
          targetUrl: dto.targetUrl,
          subscribedEvents: dto.subscribedEvents,
          isActive: dto.isActive,
          maxRetries: dto.maxRetries,
          timeoutMs: dto.timeoutMs,
        },
        select: {
          id: true,
          name: true,
          targetUrl: true,
          subscribedEvents: true,
          isActive: true,
          maxRetries: true,
          timeoutMs: true,
          updatedAt: true,
        },
      }),
    );

    await this.audit.log({ action: 'webhook.updated', resourceType: 'Webhook', resourceId: id });
    return updated;
  }

  async remove(id: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const res = await this.prisma.withTenantTransaction((tx) =>
      tx.webhook.deleteMany({ where: { id, tenantId } }),
    );
    if (res.count === 0) throw new NotFoundException('Webhook not found.');
    await this.audit.log({ action: 'webhook.deleted', resourceType: 'Webhook', resourceId: id });
    return { deleted: true };
  }

  async listDeliveries(webhookId: string, limit = 50) {
    const tenantId = this.tenantContext.requireTenantId();
    const deliveries = await this.prisma.withTenantTransaction((tx) =>
      tx.webhookDelivery.findMany({
        where: { tenantId, webhookId },
        orderBy: { createdAt: 'desc' },
        take: Math.min(100, Math.max(1, limit)),
      }),
    );
    return { data: deliveries };
  }

  async sendTestEvent(webhookId: string) {
    const tenantId = this.tenantContext.requireTenantId();
    const hook = await this.prisma.withTenantTransaction((tx) =>
      tx.webhook.findFirst({ where: { id: webhookId, tenantId } }),
    );
    if (!hook) throw new NotFoundException('Webhook not found.');

    await this.enqueueForWebhooks(tenantId, WebhookEvent.CHECKPOINT_SCANNED, [hook], {
      test: true,
      message: 'Parto Guard webhook connectivity verification',
    });
    return { queued: true, webhookId };
  }

  /**
   * Finds all active tenant webhooks subscribed to `eventType`, inserts PENDING
   * delivery records, and enqueues BullMQ jobs with exponential backoff retries.
   */
  async dispatchEvent(
    tenantId: string,
    eventType: WebhookEvent,
    data: Record<string, unknown>,
  ): Promise<number> {
    const hooks = await this.prisma.withTenantTransaction(
      (tx) =>
        tx.webhook.findMany({
          where: {
            tenantId,
            isActive: true,
            subscribedEvents: { has: eventType },
          },
        }),
      { tenantId, isSuperAdmin: false },
    );

    if (hooks.length === 0) return 0;
    await this.enqueueForWebhooks(tenantId, eventType, hooks, data);
    return hooks.length;
  }

  private async enqueueForWebhooks(
    tenantId: string,
    eventType: WebhookEvent,
    hooks: Array<{
      id: string;
      targetUrl: string;
      signingSecretEnc: string;
      customHeadersJson: Prisma.JsonValue;
      maxRetries: number;
      timeoutMs: number;
    }>,
    data: Record<string, unknown>,
  ): Promise<void> {
    const eventName = WEBHOOK_EVENT_NAMES[eventType];
    const occurredAtUtc = new Date().toISOString();

    for (const hook of hooks) {
      const deliveryId = crypto.randomUUID();
      const envelope: OutboundWebhookEnvelope = {
        id: deliveryId,
        event: eventName,
        tenantId,
        occurredAtUtc,
        data,
      };

      await this.prisma.withTenantTransaction(
        (tx) =>
          tx.webhookDelivery.create({
            data: {
              id: deliveryId,
              tenantId,
              webhookId: hook.id,
              eventType,
              payloadJson: envelope as unknown as Prisma.InputJsonValue,
              status: WebhookDeliveryStatus.PENDING,
            },
          }),
        { tenantId, isSuperAdmin: false },
      );

      const jobData: WebhookJobData = {
        deliveryId,
        webhookId: hook.id,
        tenantId,
        eventType,
        targetUrl: hook.targetUrl,
        signingSecretEnc: hook.signingSecretEnc,
        customHeaders: (hook.customHeadersJson as Record<string, string>) ?? {},
        timeoutMs: hook.timeoutMs,
        maxRetries: hook.maxRetries,
        envelope,
      };

      if (this.queue) {
        await this.queue.add(eventName, jobData, {
          jobId: deliveryId,
          attempts: hook.maxRetries,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 500,
          removeOnFail: 1000,
        });
      }
    }
  }

  /**
   * Executes a single signed HTTP POST webhook delivery and records status in `webhook_deliveries`.
   */
  async processDeliveryJob(job: Job<WebhookJobData>): Promise<void> {
    const data = job.data;
    const attemptNumber = job.attemptsMade + 1;
    const rawBody = JSON.stringify(data.envelope);
    const timestampSec = Math.floor(Date.now() / 1000);
    const secret = decryptSecret(data.signingSecretEnc);
    const signature = signWebhookPayload(secret, rawBody, timestampSec);

    let responseStatus: number | null = null;
    let responseBody: string | null = null;
    let errorMessage: string | null = null;

    try {
      const response = await fetch(data.targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': process.env.WEBHOOK_USER_AGENT ?? 'PartoGuard-Webhook/1.0',
          'X-Parto-Event': data.envelope.event,
          'X-Parto-Delivery': data.deliveryId,
          'X-Parto-Signature': signature,
          'X-Parto-Signature-256': signature,
          ...data.customHeaders,
        },
        body: rawBody,
        signal: AbortSignal.timeout(data.timeoutMs),
      });

      responseStatus = response.status;
      responseBody = (await response.text()).slice(0, 2000);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${responseBody.slice(0, 200)}`);
      }

      await this.prisma.withTenantTransaction(
        async (tx) => {
          await tx.webhookDelivery.update({
            where: { id: data.deliveryId },
            data: {
              status: WebhookDeliveryStatus.DELIVERED,
              attemptCount: attemptNumber,
              responseStatus,
              responseBody,
              deliveredAt: new Date(),
              nextRetryAt: null,
              errorMessage: null,
            },
          });
          await tx.webhook.update({
            where: { id: data.webhookId },
            data: { lastTriggeredAt: new Date(), consecutiveFailures: 0 },
          });
        },
        { tenantId: data.tenantId, isSuperAdmin: false },
      );
    } catch (err) {
      errorMessage = (err as Error).message;
      const isFinalAttempt = attemptNumber >= data.maxRetries;
      const nextDelayMs = 2000 * 2 ** (attemptNumber - 1);

      await this.prisma.withTenantTransaction(
        async (tx) => {
          await tx.webhookDelivery.update({
            where: { id: data.deliveryId },
            data: {
              status: isFinalAttempt
                ? WebhookDeliveryStatus.DEAD_LETTER
                : WebhookDeliveryStatus.FAILED,
              attemptCount: attemptNumber,
              responseStatus,
              responseBody,
              errorMessage,
              nextRetryAt: isFinalAttempt ? null : new Date(Date.now() + nextDelayMs),
            },
          });
          await tx.webhook.update({
            where: { id: data.webhookId },
            data: {
              lastTriggeredAt: new Date(),
              consecutiveFailures: { increment: 1 },
            },
          });
        },
        { tenantId: data.tenantId, isSuperAdmin: false },
      );

      throw err;
    }
  }
}
