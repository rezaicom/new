import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseModule } from './database/database.module';
import { TenantContextMiddleware } from './common/tenant/tenant-context.middleware';
import { UnifiedAuthGuard } from './common/auth/unified-auth.guard';
import { RolesGuard } from './common/tenant/roles.guard';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { UsersModule } from './modules/users/users.module';
import { SitesModule } from './modules/sites/sites.module';
import { FloorPlansModule } from './modules/floor-plans/floor-plans.module';
import { CheckpointsModule } from './modules/checkpoints/checkpoints.module';
import { RoutesModule } from './modules/routes/routes.module';
import { ShiftsModule } from './modules/shifts/shifts.module';
import { PatrolsModule } from './modules/patrols/patrols.module';
import { IncidentsModule } from './modules/incidents/incidents.module';
import { LabelsModule } from './modules/labels/labels.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { FeatureFlagsModule } from './modules/feature-flags/feature-flags.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env'],
    }),
    DatabaseModule,
    HealthModule,
    AuthModule,
    TenantsModule,
    UsersModule,
    SitesModule,
    FloorPlansModule,
    CheckpointsModule,
    RoutesModule,
    ShiftsModule,
    PatrolsModule,
    IncidentsModule,
    LabelsModule,
    SubscriptionsModule,
    WebhooksModule,
    FeatureFlagsModule,
    AuditLogsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: UnifiedAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(TenantContextMiddleware).forRoutes('*');
  }
}
