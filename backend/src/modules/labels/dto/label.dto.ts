import { ArrayMinSize, IsArray, IsBoolean, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum LabelTemplate {
  A4_GRID_2x5 = 'A4_GRID_2x5',
  A4_GRID_3x7 = 'A4_GRID_3x7',
  THERMAL_50x30MM = 'THERMAL_50x30MM',
  THERMAL_80MM = 'THERMAL_80MM',
}

export class ExportLabelsPdfDto {
  @ApiProperty({ type: [String], description: 'Checkpoint UUIDs to include in the printable PDF' })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  checkpointIds: string[];

  @ApiPropertyOptional({ enum: LabelTemplate, default: LabelTemplate.A4_GRID_2x5 })
  @IsOptional()
  @IsEnum(LabelTemplate)
  template?: LabelTemplate;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  includeQr?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  includeBarcode?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  showCuttingGuides?: boolean;
}
