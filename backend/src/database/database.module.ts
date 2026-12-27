import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { TenantContextService } from '../common/tenant/tenant-context.service';
import { AuditService } from '../common/audit/audit.service';

@Global()
@Module({
  providers: [TenantContextService, PrismaService, AuditService],
  exports: [TenantContextService, PrismaService, AuditService],
})
export class DatabaseModule {}
