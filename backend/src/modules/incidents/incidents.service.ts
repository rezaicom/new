import { Injectable, NotFoundException } from '@nestjs/common';
import {
  IncidentSeverity,
  IncidentStatus,
  IncidentType,
  Prisma,
  WebhookEvent,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { AuditService } from '../../common/audit/audit.service';
import {
  ALLOWED_EVIDENCE_IMAGE_MIMES,
  ALLOWED_VOICE_MIMES,
  saveTenantUpload,
} from '../../common/storage/upload.util';
import { WebhooksService } from '../webhooks/webhooks.service';
import { CreateIncidentDto, TriggerSosDto, UpdateIncidentStatusDto } from './dto/incident.dto';

@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly webhooks: WebhooksService,
  ) {}

  async list(filters: { siteId?: string; status?: IncidentStatus; incidentType?: IncidentType }) {
    const tenantId = this.tenantContext.requireTenantId();
    const incidents = await this.prisma.withTenantTransaction((tx) =>
      tx.incident.findMany({
        where: {
          tenantId,
          ...(filters.siteId ? { siteId: filters.siteId } : {}),
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.incidentType ? { incidentType: filters.incidentType } : {}),
        },
        orderBy: { reportedAt: 'desc' },
        take: 100,
        include: {
          site: { select: { id: true, name: true, code: true } },
          guard: { select: { id: true, fullName: true, employeeCode: true } },
          checkpoint: { select: { id: true, code: true, title: true } },
        },
      }),
    );
    return { data: incidents };
  }

  async create(
    dto: CreateIncidentDto,
    files?: { photo?: Express.Multer.File[]; voice?: Express.Multer.File[] },
  ) {
    const tenantId = this.tenantContext.requireTenantId();
    const guardId = this.tenantContext.requireUserId();

    // Idempotency check
    const existing = await this.prisma.withTenantTransaction((tx) =>
      tx.incident.findUnique({
        where: { tenantId_clientEventId: { tenantId, clientEventId: dto.clientEventId } },
      }),
    );
    if (existing) return existing;

    const photoUrls: string[] = [...(dto.photoUrls ?? [])];
    if (files?.photo) {
      for (const file of files.photo) {
        const saved = await saveTenantUpload({
          tenantId,
          category: 'incident-photos',
          mimeType: file.mimetype,
          buffer: file.buffer,
          allowedMimes: ALLOWED_EVIDENCE_IMAGE_MIMES,
          maxSizeBytes: 8 * 1024 * 1024,
        });
        photoUrls.push(saved.publicUrl);
      }
    }

    let voiceNoteUrl = dto.voiceNoteUrl ?? null;
    if (files?.voice?.[0]) {
      const savedVoice = await saveTenantUpload({
        tenantId,
        category: 'incident-audio',
        mimeType: files.voice[0].mimetype,
        buffer: files.voice[0].buffer,
        allowedMimes: ALLOWED_VOICE_MIMES,
        maxSizeBytes: 10 * 1024 * 1024,
      });
      voiceNoteUrl = savedVoice.publicUrl;
    }

    const incident = await this.prisma.withTenantTransaction((tx) =>
      tx.incident.create({
        data: {
          tenantId,
          siteId: dto.siteId,
          shiftId: dto.shiftId ?? null,
          checkpointId: dto.checkpointId ?? null,
          floorPlanId: dto.floorPlanId ?? null,
          guardId,
          clientEventId: dto.clientEventId,
          incidentType: dto.incidentType,
          severity: dto.severity,
          title: dto.title,
          description: dto.description ?? null,
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          floorX: dto.floorX ?? null,
          floorY: dto.floorY ?? null,
          photoUrls: photoUrls as Prisma.InputJsonValue,
          voiceNoteUrl,
          reportedAt: new Date(dto.reportedAt),
        },
      }),
    );

    await this.audit.log({
      action:
        incident.incidentType === IncidentType.SOS_PANIC
          ? 'incident.sos_triggered'
          : 'incident.reported',
      resourceType: 'Incident',
      resourceId: incident.id,
      newValues: { severity: incident.severity, type: incident.incidentType },
    });

    const eventType =
      incident.incidentType === IncidentType.SOS_PANIC
        ? WebhookEvent.SOS_TRIGGERED
        : WebhookEvent.INCIDENT_REPORTED;

    this.webhooks
      .dispatchEvent(tenantId, eventType, {
        incidentId: incident.id,
        siteId: incident.siteId,
        guardId,
        incidentType: incident.incidentType,
        severity: incident.severity,
        title: incident.title,
        latitude: incident.latitude,
        longitude: incident.longitude,
        reportedAt: incident.reportedAt.toISOString(),
      })
      .catch(() => undefined);

    return incident;
  }

  async triggerSos(dto: TriggerSosDto) {
    return this.create({
      clientEventId: dto.clientEventId,
      siteId: dto.siteId,
      shiftId: dto.shiftId,
      incidentType: IncidentType.SOS_PANIC,
      severity: IncidentSeverity.CRITICAL,
      title: dto.message?.trim() || 'هشدار اضطراری SOS نگهبان',
      description: 'Panic SOS button triggered from guard device.',
      latitude: dto.latitude,
      longitude: dto.longitude,
      reportedAt: new Date().toISOString(),
    });
  }

  async updateStatus(id: string, dto: UpdateIncidentStatusDto) {
    const tenantId = this.tenantContext.requireTenantId();
    const actorUserId = this.tenantContext.getContext()?.userId ?? null;

    const existing = await this.prisma.withTenantTransaction((tx) =>
      tx.incident.findFirst({ where: { id, tenantId } }),
    );
    if (!existing) throw new NotFoundException('Incident not found.');

    const now = new Date();
    const updated = await this.prisma.withTenantTransaction((tx) =>
      tx.incident.update({
        where: { id },
        data: {
          status: dto.status,
          resolutionNotes: dto.resolutionNotes ?? existing.resolutionNotes,
          ...(dto.status === IncidentStatus.ACKNOWLEDGED
            ? { acknowledgedById: actorUserId, acknowledgedAt: now }
            : {}),
          ...(dto.status === IncidentStatus.RESOLVED || dto.status === IncidentStatus.CLOSED
            ? { resolvedById: actorUserId, resolvedAt: now }
            : {}),
        },
      }),
    );

    await this.audit.log({
      action: 'incident.status_updated',
      resourceType: 'Incident',
      resourceId: id,
      oldValues: { status: existing.status },
      newValues: { status: updated.status },
    });

    return updated;
  }
}
