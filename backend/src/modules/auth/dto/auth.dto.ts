import {
  IsArray,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginDto {
  @ApiPropertyOptional({
    description: 'Tenant slug for organization users; omit for SUPER_ADMIN',
    example: 'pars-industrial-demo',
  })
  @IsOptional()
  @IsString()
  tenantSlug?: string;

  @ApiProperty({
    description: 'Email address or Iranian mobile phone (+989...)',
    example: 'guard@pars-demo.ir',
  })
  @IsString()
  @IsNotEmpty()
  identifier: string;

  @ApiProperty({ example: 'Guard@1405' })
  @IsString()
  @MinLength(6)
  password: string;

  @ApiPropertyOptional({ example: 'android-pixel-8-001' })
  @IsOptional()
  @IsString()
  deviceId?: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}

export class CreateApiKeyDto {
  @ApiProperty({ example: 'ERP Patrol Sync Integration' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({
    example: ['patrols:read', 'incidents:read', 'webhooks:manage'],
    default: ['*'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  scopes?: string[];

  @ApiPropertyOptional({ default: 120 })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(10000)
  rateLimitPm?: number;

  @ApiPropertyOptional({ description: 'Optional ISO-8601 expiration timestamp' })
  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}
