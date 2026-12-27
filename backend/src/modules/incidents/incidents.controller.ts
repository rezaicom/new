import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { IncidentStatus, IncidentType, UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { IncidentsService } from './incidents.service';
import { CreateIncidentDto, TriggerSosDto, UpdateIncidentStatusDto } from './dto/incident.dto';

@ApiTags('Incidents & SOS')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('incidents')
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Get()
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)
  @ApiQuery({ name: 'siteId', required: false })
  @ApiQuery({ name: 'status', enum: IncidentStatus, required: false })
  @ApiQuery({ name: 'incidentType', enum: IncidentType, required: false })
  @ApiOperation({ summary: 'List tenant incidents and SOS alerts' })
  list(
    @Query('siteId') siteId?: string,
    @Query('status') status?: IncidentStatus,
    @Query('incidentType') incidentType?: IncidentType,
  ) {
    return this.incidentsService.list({ siteId, status, incidentType });
  }

  @Post()
  @Roles(UserRole.GUARD, UserRole.SUPERVISOR, UserRole.ORG_ADMIN)
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'photo', maxCount: 4 },
        { name: 'voice', maxCount: 1 },
      ],
      { limits: { fileSize: 10 * 1024 * 1024 } },
    ),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({ summary: 'Report a field incident with optional live photo and voice note' })
  create(
    @Body() dto: CreateIncidentDto,
    @UploadedFiles() files?: { photo?: Express.Multer.File[]; voice?: Express.Multer.File[] },
  ) {
    return this.incidentsService.create(dto, files);
  }

  @Post('sos')
  @Roles(UserRole.GUARD, UserRole.SUPERVISOR, UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Trigger an immediate CRITICAL SOS panic alert and outbound webhook' })
  triggerSos(@Body() dto: TriggerSosDto) {
    return this.incidentsService.triggerSos(dto);
  }

  @Patch(':id/status')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiOperation({ summary: 'Acknowledge or resolve an incident' })
  updateStatus(@Param('id') id: string, @Body() dto: UpdateIncidentStatusDto) {
    return this.incidentsService.updateStatus(id, dto);
  }
}
