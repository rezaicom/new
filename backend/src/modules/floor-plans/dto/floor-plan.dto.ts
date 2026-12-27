import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateFloorPlanDto {
  @ApiProperty({ example: 'سالن انبار شماره ۱ - همکف' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  name: string;

  @ApiPropertyOptional({ example: 'ساختمان انبار A' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  buildingName?: string;

  @ApiPropertyOptional({ example: 'همکف' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  floorLabel?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ default: 1600 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  imageWidthPx?: number;

  @ApiPropertyOptional({ default: 900 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  imageHeightPx?: number;

  @ApiPropertyOptional({ example: 0.05 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.0001)
  scaleMetersPerPixel?: number;
}
