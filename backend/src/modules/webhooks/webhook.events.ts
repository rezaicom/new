import * as crypto from 'crypto';
import { WebhookEvent } from '@prisma/client';

export const WEBHOOK_EVENT_NAMES: Record<WebhookEvent, string> = {
  CHECKPOINT_SCANNED: 'checkpoint.scanned',
  PATROL_MISSED: 'patrol.missed',
  FRAUD_DETECTED: 'fraud.detected',
  INCIDENT_REPORTED: 'incident.reported',
  SOS_TRIGGERED: 'sos.triggered',
};

export interface OutboundWebhookEnvelope<T = Record<string, unknown>> {
  id: string;
  event: string;
  tenantId: string;
  occurredAtUtc: string;
  data: T;
}

/**
 * Signs an outbound webhook JSON payload using HMAC-SHA256 (`X-Parto-Signature-256`).
 */
export function signWebhookPayload(secret: string, rawBody: string, timestampSec: number): string {
  const mac = crypto
    .createHmac('sha256', secret)
    .update(`${timestampSec}.${rawBody}`)
    .digest('hex');
  return `t=${timestampSec},v1=${mac}`;
}
