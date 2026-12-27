import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { TenantsService } from './tenants.service';
import { CreateTenantDto, UpdateTenantDto } from './dto/tenant.dto';

@ApiTags('Tenants')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'List all organizations (SUPER_ADMIN only)' })
  listAll() {
    return this.tenantsService.listAll();
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Provision a new tenant with HMAC QR key and 14-day trial (SUPER_ADMIN)' })
  create(@Body() dto: CreateTenantDto) {
    return this.tenantsService.create(dto);
  }

  @Get('current')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)
  @ApiOperation({ summary: 'Get current organization profile and anti-fraud policy' })
  getCurrent() {
    return this.tenantsService.getCurrent();
  }

  @Patch('current')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Update current organization settings and anti-fraud policy' })
  updateCurrent(@Body() dto: UpdateTenantDto) {
    return this.tenantsService.updateCurrent(dto);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update tenant status or policy by ID (SUPER_ADMIN)' })
  updateById(@Param('id') id: string, @Body() dto: UpdateTenantDto) {
    return this.tenantsService.updateById(id, dto);
  }
}
