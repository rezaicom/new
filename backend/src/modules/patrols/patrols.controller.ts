import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { PatrolVerificationStatus, UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { PatrolsService } from './patrols.service';
import { PatrolBatchSyncDto } from './dto/patrol-sync.dto';

@ApiTags('Patrols & Anti-Fraud Sync')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller()
export class PatrolsController {
  constructor(private readonly patrolsService: PatrolsService) {}

  @Post('patrol-logs/sync')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.GUARD, UserRole.SUPERVISOR, UserRole.ORG_ADMIN)
  @ApiOperation({
    summary: 'Idempotent batch ingestion of offline/online guard patrol scans with anti-fraud verification',
  })
  syncPatrolLogs(@Body() dto: PatrolBatchSyncDto) {
    return this.patrolsService.syncBatch(dto);
  }

  @Post('patrols/sync-batch')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.GUARD, UserRole.SUPERVISOR, UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'OpenAPI alias for /patrol-logs/sync' })
  syncBatchAlias(@Body() dto: PatrolBatchSyncDto) {
    return this.patrolsService.syncBatch(dto);
  }

  @Get('patrol-logs')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)
  @ApiQuery({ name: 'siteId', required: false })
  @ApiQuery({ name: 'shiftId', required: false })
  @ApiQuery({ name: 'guardId', required: false })
  @ApiQuery({ name: 'status', enum: PatrolVerificationStatus, required: false })
  @ApiOperation({ summary: 'List patrol logs with anti-fraud status and pagination' })
  listLogs(
    @Query('siteId') siteId?: string,
    @Query('shiftId') shiftId?: string,
    @Query('guardId') guardId?: string,
    @Query('status') status?: PatrolVerificationStatus,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.patrolsService.listLogs({
      siteId,
      shiftId,
      guardId,
      status,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }

  @Get('reports/compliance')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiQuery({ name: 'fromJalali', required: false, example: '1405/10/01' })
  @ApiQuery({ name: 'toJalali', required: false, example: '1405/10/30' })
  @ApiQuery({ name: 'siteId', required: false })
  @ApiOperation({ summary: 'Patrol compliance %, missed checkpoints, and anti-fraud breakdown' })
  complianceReport(
    @Query('fromJalali') fromJalali?: string,
    @Query('toJalali') toJalali?: string,
    @Query('siteId') siteId?: string,
  ) {
    return this.patrolsService.getComplianceReport({ fromJalali, toJalali, siteId });
  }
}
