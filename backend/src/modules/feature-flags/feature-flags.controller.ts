import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { FeatureFlagsService } from './feature-flags.service';
import { UpsertFeatureFlagDto } from './dto/feature-flag.dto';

@ApiTags('Webhooks & Feature Flags')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('feature-flags')
export class FeatureFlagsController {
  constructor(private readonly featureFlagsService: FeatureFlagsService) {}

  @Get()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)
  @ApiOperation({ summary: 'Resolve effective feature flags (global defaults + tenant overrides)' })
  resolveAll() {
    return this.featureFlagsService.resolveAll();
  }

  @Put()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Create or update a tenant feature flag (or global flag as SUPER_ADMIN)' })
  upsert(@Body() dto: UpsertFeatureFlagDto) {
    return this.featureFlagsService.upsert(dto);
  }
}
