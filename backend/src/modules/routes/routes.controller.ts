import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { RoutesService } from './routes.service';
import { CreateRouteDto, UpdateRouteDto } from './dto/route.dto';

@ApiTags('Routes & Shifts')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('routes')
export class RoutesController {
  constructor(private readonly routesService: RoutesService) {}

  @Get()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)
  @ApiQuery({ name: 'siteId', required: false })
  @ApiOperation({ summary: 'List patrol routes with ordered checkpoint sequences' })
  list(@Query('siteId') siteId?: string) {
    return this.routesService.list(siteId);
  }

  @Post()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiOperation({ summary: 'Create a patrol route (ordered or unordered)' })
  create(@Body() dto: CreateRouteDto) {
    return this.routesService.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiOperation({ summary: 'Update a patrol route and replace its checkpoint sequence' })
  update(@Param('id') id: string, @Body() dto: UpdateRouteDto) {
    return this.routesService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Soft-delete a patrol route' })
  remove(@Param('id') id: string) {
    return this.routesService.softDelete(id);
  }
}
