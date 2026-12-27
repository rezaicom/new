import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { SitesService } from './sites.service';
import { CreateSiteDto, UpdateSiteDto } from './dto/site.dto';

@ApiTags('Sites & Floor Plans')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('sites')
export class SitesController {
  constructor(private readonly sitesService: SitesService) {}

  @Get()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)
  @ApiOperation({ summary: 'List active sites for the current tenant' })
  list(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.sitesService.list(page ? Number(page) : 1, limit ? Number(limit) : 50);
  }

  @Get(':id')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)
  @ApiOperation({ summary: 'Get site details including indoor floor plans and checkpoints' })
  getById(@Param('id') id: string) {
    return this.sitesService.getById(id);
  }

  @Post()
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Create a site (enforces subscription max_sites limit)' })
  create(@Body() dto: CreateSiteDto) {
    return this.sitesService.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Update a site' })
  update(@Param('id') id: string, @Body() dto: UpdateSiteDto) {
    return this.sitesService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Soft-delete a site' })
  remove(@Param('id') id: string) {
    return this.sitesService.softDelete(id);
  }
}
