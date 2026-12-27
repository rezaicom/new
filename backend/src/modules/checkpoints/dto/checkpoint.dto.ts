import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CheckpointType } from '@prisma/client';

export class CreateCheckpointDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  siteId: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  floorPlanId?: string;

  @ApiProperty({ example: 'CP-003' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  code: string;

  @ApiProperty({ example: 'اتاق سرور طبقه دوم' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'ساختمان اداری - طبقه ۲' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  zone?: string;

  @ApiPropertyOptional({ enum: CheckpointType, default: CheckpointType.OUTDOOR })
  @IsOptional()
  @IsEnum(CheckpointType)
  checkpointType?: CheckpointType;

  @ApiPropertyOptional({ example: 35.7016 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ example: 51.2315 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ default: 35 })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(5000)
  geofenceRadiusMeters?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  floorX?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  floorY?: number;

  @ApiPropertyOptional({ example: '04:C3:4D:5E:6F:70:82' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  nfcUid?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requireNfc?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  requireQrOrBarcode?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  requireGeofence?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requireLivePhoto?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  blockMockLocation?: boolean;
}

export class UpdateCheckpointDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(180)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  zone?: string;

  @ApiPropertyOptional({ enum: CheckpointType })
  @IsOptional()
  @IsEnum(CheckpointType)
  checkpointType?: CheckpointType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(5000)
  geofenceRadiusMeters?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nfcUid?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireNfc?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireGeofence?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requireLivePhoto?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  blockMockLocation?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class PinCheckpointFloorDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  floorPlanId: string;

  @ApiProperty({ minimum: 0, maximum: 1, example: 0.45 })
  @IsNumber()
  @Min(0)
  @Max(1)
  floorX: number;

  @ApiProperty({ minimum: 0, maximum: 1, example: 0.62 })
  @IsNumber()
  @Min(0)
  @Max(1)
  floorY: number;
}
