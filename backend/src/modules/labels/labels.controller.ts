import { BadRequestException, Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { LabelsService } from './labels.service';
import { ExportLabelsPdfDto } from './dto/label.dto';

@ApiTags('Checkpoints & Labels')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('labels')
export class LabelsController {
  constructor(private readonly labelsService: LabelsService) {}

  @Post('export-pdf')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiQuery({ name: 'format', enum: ['a4', 'thermal'], required: false })
  @ApiQuery({ name: 'thermalSize', enum: ['50x30mm', '80mm'], required: false })
  @ApiOperation({
    summary: 'Export printable PDF sheets (format=a4 grid with cutting guides OR format=thermal 50x30mm/80mm) with Persian RTL Vazirmatn text, signed QR, and Code128 barcode',
  })
  async exportPdfPost(
    @Body() dto: ExportLabelsPdfDto,
    @Res() res: Response,
    @Query('format') format?: 'a4' | 'thermal',
    @Query('thermalSize') thermalSize?: '50x30mm' | '80mm',
  ) {
    const { buffer, filename } = await this.labelsService.exportPdfForTenant(
      dto,
      format,
      thermalSize,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }

  @Get('export-pdf')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiQuery({ name: 'checkpointIds', description: 'Comma-separated checkpoint UUIDs' })
  @ApiQuery({ name: 'format', enum: ['a4', 'thermal'], required: false })
  @ApiQuery({ name: 'thermalSize', enum: ['50x30mm', '80mm'], required: false })
  @ApiOperation({ summary: 'Direct GET PDF label download/print endpoint' })
  async exportPdfGet(
    @Query('checkpointIds') checkpointIdsCsv: string,
    @Res() res: Response,
    @Query('format') format?: 'a4' | 'thermal',
    @Query('thermalSize') thermalSize?: '50x30mm' | '80mm',
  ) {
    const checkpointIds = (checkpointIdsCsv ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (checkpointIds.length === 0) {
      throw new BadRequestException('checkpointIds query parameter is required.');
    }

    const { buffer, filename } = await this.labelsService.exportPdfForTenant(
      { checkpointIds },
      format,
      thermalSize,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }
}
