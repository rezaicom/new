import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { FloorPlansService } from './floor-plans.service';
import { CreateFloorPlanDto } from './dto/floor-plan.dto';

@ApiTags('Sites & Floor Plans')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller()
export class FloorPlansController {
  constructor(private readonly floorPlansService: FloorPlansService) {}

  @Get('sites/:siteId/floor-plans')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR, UserRole.GUARD)
  @ApiOperation({ summary: 'List indoor floor plans and pinned checkpoints for a site' })
  listBySite(@Param('siteId') siteId: string) {
    return this.floorPlansService.listBySite(siteId);
  }

  @Post('sites/:siteId/floor-plans')
  @Roles(UserRole.ORG_ADMIN)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload an indoor floor plan image (PNG/JPG/SVG/PDF)' })
  upload(
    @Param('siteId') siteId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CreateFloorPlanDto,
  ) {
    return this.floorPlansService.upload(siteId, file, dto);
  }

  @Delete('floor-plans/:id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Soft-delete an indoor floor plan' })
  remove(@Param('id') id: string) {
    return this.floorPlansService.softDelete(id);
  }
}
