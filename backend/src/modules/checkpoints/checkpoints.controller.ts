import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { CheckpointsService } from './checkpoints.service';
import {
  CreateCheckpointDto,
  PinCheckpointFloorDto,
  UpdateCheckpointDto,
} from './dto/checkpoint.dto';

@ApiTags('Checkpoints & Labels')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('checkpoints')
export class CheckpointsController {
  constructor(private readonly checkpointsService: CheckpointsService) {}

  @Get()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)
  @ApiQuery({ name: 'siteId', required: false })
  @ApiQuery({ name: 'floorPlanId', required: false })
  @ApiOperation({ summary: 'List checkpoints filtered by site or indoor floor plan' })
  list(@Query('siteId') siteId?: string, @Query('floorPlanId') floorPlanId?: string) {
    return this.checkpointsService.list({ siteId, floorPlanId });
  }

  @Post()
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({
    summary: 'Create checkpoint with HMAC-signed QR token & Code128 barcode (enforces license limit)',
  })
  create(@Body() dto: CreateCheckpointDto) {
    return this.checkpointsService.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiOperation({ summary: 'Update checkpoint metadata, GPS coordinates, NFC UID, or anti-fraud rules' })
  update(@Param('id') id: string, @Body() dto: UpdateCheckpointDto) {
    return this.checkpointsService.update(id, dto);
  }

  @Patch(':id/floor-pin')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiOperation({ summary: 'Pin checkpoint onto relative (floorX, floorY) indoor floor plan coordinates' })
  pinToFloorPlan(@Param('id') id: string, @Body() dto: PinCheckpointFloorDto) {
    return this.checkpointsService.pinToFloorPlan(id, dto);
  }

  @Post(':id/rotate-qr')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Increment QR version and re-sign HMAC token to revoke old labels' })
  rotateQr(@Param('id') id: string) {
    return this.checkpointsService.rotateQrToken(id);
  }

  @Delete(':id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Soft-delete a checkpoint' })
  remove(@Param('id') id: string) {
    return this.checkpointsService.softDelete(id);
  }
}
