import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ShiftStatus, UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { ShiftsService } from './shifts.service';
import { CreateShiftDto, UpdateShiftDto } from './dto/shift.dto';

@ApiTags('Routes & Shifts')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('shifts')
export class ShiftsController {
  constructor(private readonly shiftsService: ShiftsService) {}

  @Get()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiQuery({ name: 'siteId', required: false })
  @ApiQuery({ name: 'guardId', required: false })
  @ApiQuery({ name: 'jalaliDate', required: false, example: '1405/10/06' })
  @ApiQuery({ name: 'status', enum: ShiftStatus, required: false })
  @ApiOperation({ summary: 'List shifts filtered by site, guard, Jalali date, or status' })
  list(
    @Query('siteId') siteId?: string,
    @Query('guardId') guardId?: string,
    @Query('jalaliDate') jalaliDate?: string,
    @Query('status') status?: ShiftStatus,
  ) {
    return this.shiftsService.list({ siteId, guardId, jalaliDate, status });
  }

  @Get('active-for-guard')
  @Roles(UserRole.GUARD, UserRole.SUPERVISOR, UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Fetch active shift and route checkpoints offline bundle for guard' })
  activeForGuard() {
    return this.shiftsService.getActiveForGuard();
  }

  @Post()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiOperation({ summary: 'Schedule a new patrol shift with Jalali date & grace thresholds' })
  create(@Body() dto: CreateShiftDto) {
    return this.shiftsService.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiOperation({ summary: 'Update a shift assignment, thresholds, or status' })
  update(@Param('id') id: string, @Body() dto: UpdateShiftDto) {
    return this.shiftsService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Cancel and soft-delete a shift' })
  remove(@Param('id') id: string) {
    return this.shiftsService.softDelete(id);
  }
}
