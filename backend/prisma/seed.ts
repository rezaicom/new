import {
  PrismaClient,
  UserRole,
  TenantStatus,
  CheckpointType,
  ShiftStatus,
  SubscriptionProvider,
  SubscriptionStatus,
  WebhookEvent,
} from '@prisma/client';
import * as crypto from 'crypto';

const prisma = new PrismaClient();

function hashPasswordDemo(plain: string): string {
  // Deterministic scrypt hash for development seeding (Phase 3 AuthService uses argon2/scrypt)
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

async function main() {
  console.log('🌱 Seeding Parto Guard (پرتو گشت) multi-tenant database...');

  // Execute under Super Admin RLS context for seeding
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.is_super_admin', 'true', true)`;

    // 1. Platform Super Admin
    const superAdmin = await tx.user.upsert({
      where: { id: '00000000-0000-4000-8000-000000000001' },
      update: {},
      create: {
        id: '00000000-0000-4000-8000-000000000001',
        tenantId: null,
        role: UserRole.SUPER_ADMIN,
        fullName: 'مدیر کل سامانه پرتو گشت',
        email: 'superadmin@partoguard.ir',
        phone: '+989120000001',
        passwordHash: hashPasswordDemo('SuperAdmin@1405'),
        isActive: true,
      },
    });

    // 2. Global Default Feature Flags
    const globalFlags = [
      {
        flagKey: 'sms_gateway',
        isEnabled: false,
        description: 'Kavenegar / Ghasedak SMS alert integration for missed patrols & SOS',
      },
      {
        flagKey: 'telegram_bot',
        isEnabled: false,
        description: 'Telegram Bot real-time incident & shift notifications',
      },
      {
        flagKey: 'bale_bot',
        isEnabled: false,
        description: 'Bale Messenger Bot notifications for Iranian enterprise compliance',
      },
      {
        flagKey: 'attendance_sync',
        isEnabled: false,
        description: 'Third-party HR / Attendance webhook sync',
      },
      {
        flagKey: 'live_camera_watermark',
        isEnabled: true,
        description: 'Enforce live camera capture with timestamp + GPS + guard watermark',
      },
    ];

    for (const flag of globalFlags) {
      const existing = await tx.featureFlag.findFirst({
        where: { tenantId: null, flagKey: flag.flagKey },
      });
      if (!existing) {
        await tx.featureFlag.create({
          data: {
            tenantId: null,
            flagKey: flag.flagKey,
            isEnabled: flag.isEnabled,
            description: flag.description,
          },
        });
      }
    }

    // 3. Demo Organization Tenant (شرکت صنعتی پارس نمونه)
    const tenant = await tx.tenant.upsert({
      where: { slug: 'pars-industrial-demo' },
      update: {},
      create: {
        name: 'مجتمع صنعتی پارس نمونه',
        legalName: 'شرکت صنایع پارس نمونه (سهامی خاص)',
        slug: 'pars-industrial-demo',
        status: TenantStatus.ACTIVE,
        defaultLocale: 'fa',
        timezone: 'Asia/Tehran',
        qrSigningKeyEnc: crypto.randomBytes(32).toString('hex'),
        antiFraudPolicyJson: {
          defaultGeofenceRadiusMeters: 35,
          blockMockLocation: true,
          maxAllowedClockSkewSeconds: 120,
          requireLiveCameraByDefault: false,
          watermarkFormat: '{tenant} | {checkpoint} | {guard} | {jalaliDateTime} | {lat},{lng}',
        },
      },
    });

    // 4. Active Subscription (Enterprise Trial / Demo)
    const existingSub = await tx.subscription.findFirst({
      where: { tenantId: tenant.id, planCode: 'PRO_MONTHLY' },
    });
    if (!existingSub) {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
      await tx.subscription.create({
        data: {
          tenantId: tenant.id,
          planCode: 'PRO_MONTHLY',
          planName: 'پلن حرفه‌ای سازمان‌ها',
          provider: SubscriptionProvider.MANUAL,
          status: SubscriptionStatus.ACTIVE,
          maxGuards: 50,
          maxCheckpoints: 200,
          maxSites: 10,
          maxStorageMb: 10240,
          startsAt: now,
          expiresAt,
          externalSku: 'parto_pro_monthly',
        },
      });
    }

    // 5. Tenant Users (Org Admin, Supervisor, Guard)
    const orgAdmin = await tx.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: 'admin@pars-demo.ir' } },
      update: {},
      create: {
        tenantId: tenant.id,
        role: UserRole.ORG_ADMIN,
        fullName: 'مهندس رضا کریمی',
        email: 'admin@pars-demo.ir',
        phone: '+989121112233',
        employeeCode: 'ADM-001',
        passwordHash: hashPasswordDemo('OrgAdmin@1405'),
      },
    });

    await tx.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: 'supervisor@pars-demo.ir' } },
      update: {},
      create: {
        tenantId: tenant.id,
        role: UserRole.SUPERVISOR,
        fullName: 'حسین محمدی (سرشیفت)',
        email: 'supervisor@pars-demo.ir',
        phone: '+989121112244',
        employeeCode: 'SUP-001',
        passwordHash: hashPasswordDemo('Supervisor@1405'),
      },
    });

    const guard = await tx.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: 'guard@pars-demo.ir' } },
      update: {},
      create: {
        tenantId: tenant.id,
        role: UserRole.GUARD,
        fullName: 'علی رضایی (نگهبان)',
        email: 'guard@pars-demo.ir',
        phone: '+989121112255',
        employeeCode: 'GRD-101',
        passwordHash: hashPasswordDemo('Guard@1405'),
      },
    });

    // 6. Demo Site (Tehran Industrial Complex)
    const site = await tx.site.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: 'SITE-THR-01' } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: 'کارخانه مرکزی تهران',
        code: 'SITE-THR-01',
        address: 'تهران، جاده مخصوص کرج، کیلومتر ۱۲',
        latitude: 35.7012,
        longitude: 51.2314,
        defaultGeofenceMeter: 35,
      },
    });

    // 7. Demo Indoor Floor Plan (Warehouse Hall A)
    let floorPlan = await tx.floorPlan.findFirst({
      where: { tenantId: tenant.id, siteId: site.id, name: 'سالن انبار شماره ۱ - همکف' },
    });
    if (!floorPlan) {
      floorPlan = await tx.floorPlan.create({
        data: {
          tenantId: tenant.id,
          siteId: site.id,
          name: 'سالن انبار شماره ۱ - همکف',
          buildingName: 'ساختمان انبار A',
          floorLabel: 'همکف',
          sortOrder: 1,
          imageUrl: '/uploads/demo/warehouse-floor-1.svg',
          originalMimeType: 'image/svg+xml',
          imageWidthPx: 1600,
          imageHeightPx: 900,
          scaleMetersPerPixel: 0.05,
        },
      });
    }

    // 8. Checkpoints (Outdoor Gate + Indoor Warehouse Pin)
    const cpGate = await tx.checkpoint.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: 'CP-001' } },
      update: {},
      create: {
        tenantId: tenant.id,
        siteId: site.id,
        code: 'CP-001',
        title: 'درب ورودی اصلی نگهبانی',
        zone: 'محوطه بیرونی',
        checkpointType: CheckpointType.OUTDOOR,
        latitude: 35.7014,
        longitude: 51.2311,
        geofenceRadiusMeters: 30,
        nfcUid: '04:A1:2B:3C:4D:5E:80',
        qrPayloadToken: `pgv1_${tenant.slug}_CP-001_v1`,
        barcodeValue: 'PG-THR01-001',
        requireGeofence: true,
        requireLivePhoto: true,
        blockMockLocation: true,
      },
    });

    const cpWarehouse = await tx.checkpoint.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: 'CP-002' } },
      update: {},
      create: {
        tenantId: tenant.id,
        siteId: site.id,
        floorPlanId: floorPlan.id,
        code: 'CP-002',
        title: 'تابلو برق اصلی انبار A',
        zone: 'انبار ۱ - ضلع شمالی',
        checkpointType: CheckpointType.INDOOR,
        latitude: 35.7018,
        longitude: 51.2320,
        geofenceRadiusMeters: 50,
        floorX: 0.28,
        floorY: 0.42,
        nfcUid: '04:B2:3C:4D:5E:6F:81',
        qrPayloadToken: `pgv1_${tenant.slug}_CP-002_v1`,
        barcodeValue: 'PG-THR01-002',
        requireNfc: true,
        requireGeofence: false,
        requireLivePhoto: false,
        blockMockLocation: true,
      },
    });

    // 9. Patrol Route & Ordered Sequence
    let route = await tx.route.findFirst({
      where: { tenantId: tenant.id, siteId: site.id, name: 'مسیر گشت شبانه استاندارد' },
    });
    if (!route) {
      route = await tx.route.create({
        data: {
          tenantId: tenant.id,
          siteId: site.id,
          name: 'مسیر گشت شبانه استاندارد',
          description: 'بازدید مرتب از درب اصلی و تابلو برق انبار A',
          isOrdered: true,
          estimatedDurationMinutes: 20,
        },
      });

      await tx.routeCheckpoint.createMany({
        data: [
          {
            tenantId: tenant.id,
            routeId: route.id,
            checkpointId: cpGate.id,
            sequenceOrder: 1,
            minDwellSeconds: 15,
            isMandatory: true,
          },
          {
            tenantId: tenant.id,
            routeId: route.id,
            checkpointId: cpWarehouse.id,
            sequenceOrder: 2,
            minDwellSeconds: 20,
            maxGapMinutes: 15,
            isMandatory: true,
          },
        ],
      });
    }

    // 10. Sample Shift (Jalali Date)
    const existingShift = await tx.shift.findFirst({
      where: { tenantId: tenant.id, siteId: site.id, routeId: route.id },
    });
    if (!existingShift) {
      const startsAt = new Date();
      const endsAt = new Date(startsAt.getTime() + 8 * 60 * 60 * 1000);
      await tx.shift.create({
        data: {
          tenantId: tenant.id,
          siteId: site.id,
          routeId: route.id,
          assignedGuardId: guard.id,
          title: 'شیفت شبانه سالن مرکزی',
          jalaliDate: '1405/10/06',
          startsAt,
          endsAt,
          gracePeriodMinutes: 10,
          missedAlertThresholdMinutes: 15,
          expectedRounds: 4,
          status: ShiftStatus.ACTIVE,
        },
      });
    }

    // 11. Sample Outbound Webhook Registration
    const existingWebhook = await tx.webhook.findFirst({
      where: { tenantId: tenant.id, name: 'ERP Security Alerts' },
    });
    if (!existingWebhook) {
      await tx.webhook.create({
        data: {
          tenantId: tenant.id,
          name: 'ERP Security Alerts',
          targetUrl: 'https://hooks.example.ir/parto-guard/events',
          signingSecretEnc: crypto.randomBytes(24).toString('hex'),
          subscribedEvents: [
            WebhookEvent.CHECKPOINT_SCANNED,
            WebhookEvent.PATROL_MISSED,
            WebhookEvent.FRAUD_DETECTED,
            WebhookEvent.SOS_TRIGGERED,
          ],
          isActive: false,
        },
      });
    }

    // 12. Initial Audit Log Entry
    await tx.auditLog.create({
      data: {
        tenantId: tenant.id,
        actorUserId: superAdmin.id,
        actorRole: UserRole.SUPER_ADMIN,
        action: 'tenant.seeded',
        resourceType: 'Tenant',
        resourceId: tenant.id,
        newValuesJson: { orgAdminId: orgAdmin.id, siteId: site.id },
      },
    });
  });

  console.log('✅ Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('❌ Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
