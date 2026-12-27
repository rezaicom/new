import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ScanMethod } from '@prisma/client';

export class OfflinePatrolScanItemDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Client-generated UUID from IndexedDB ensuring idempotency per tenant',
  })
  @IsUUID()
  clientEventId: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  shiftId?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  roundNumber?: number;

  @ApiProperty({ enum: ScanMethod })
  @IsEnum(ScanMethod)
  scanMethod: ScanMethod;

  @ApiProperty({
    description: 'HMAC-signed QR payload (`PG1.<id>.<ver>.<sig>`), Code128 barcode value, or NFC tag UID',
  })
  @IsString()
  @IsNotEmpty()
  scannedPayload: string;

  @ApiProperty({ example: '2026-12-27T11:50:00.000Z' })
  @IsISO8601()
  deviceScannedAt: string;

  @ApiPropertyOptional({
    description: 'Android SystemClock.elapsedRealtime() captured at scan time',
    example: 5000000,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  deviceUptimeMs?: number;

  @ApiPropertyOptional({ example: 35.7014 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ example: 51.2311 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ example: 8.5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  gpsAccuracyMeters?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isMockLocationDetected?: boolean;

  @ApiPropertyOptional({ description: 'Optional watermarked live camera JPEG (base64 or data URL)' })
  @IsOptional()
  @IsString()
  photoBase64?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  photoWatermarkMeta?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  deviceInfo?: Record<string, unknown>;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  syncedFromOffline?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class PatrolBatchSyncDto {
  @ApiPropertyOptional({
    description: 'Current monotonic device uptime in ms when uploading the batch',
    example: 5600000,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  deviceCurrentUptimeMs?: number;

  @ApiProperty({ type: [OfflinePatrolScanItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => OfflinePatrolScanItemDto)
  scans: OfflinePatrolScanItemDto[];
}
