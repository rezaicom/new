import { IsBoolean, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpsertFeatureFlagDto {
  @ApiProperty({ example: 'telegram_bot' })
  @IsString()
  @IsNotEmpty()
  flagKey: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  isEnabled: boolean;

  @ApiPropertyOptional({ default: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  rolloutPercentage?: number;

  @ApiPropertyOptional({ example: { chatId: '-100123456' } })
  @IsOptional()
  @IsObject()
  configJson?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: 'Set true (SUPER_ADMIN only) to modify platform-wide global default flag',
  })
  @IsOptional()
  @IsBoolean()
  global?: boolean;
}
