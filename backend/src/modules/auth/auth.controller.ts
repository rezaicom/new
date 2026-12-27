import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AuthService } from './auth.service';
import { CreateApiKeyDto, LoginDto, RefreshTokenDto } from './dto/auth.dto';
import { Public } from '../../common/tenant/auth.decorators';
import { Roles } from '../../common/tenant/roles.guard';

@ApiTags('Auth')
@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('auth/login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user (email or phone + password) and obtain JWT pair' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue a new JWT access/refresh pair' })
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto);
  }

  @Post('auth/logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('BearerAuth')
  @ApiOperation({ summary: 'Revoke refresh token and close current device session' })
  logout(@Body() dto: RefreshTokenDto) {
    return this.authService.logout(dto.refreshToken);
  }

  @Get('auth/me')
  @ApiBearerAuth('BearerAuth')
  @ApiSecurity('ApiKeyAuth')
  @ApiOperation({ summary: 'Get authenticated user or API key identity' })
  me() {
    return this.authService.getMe();
  }

  @Get('auth/server-time')
  @ApiBearerAuth('BearerAuth')
  @ApiSecurity('ApiKeyAuth')
  @ApiOperation({ summary: 'Authoritative server UTC & epoch timestamp for client clock calibration' })
  serverTime() {
    return {
      serverTimeUtc: new Date().toISOString(),
      serverEpochMs: Date.now(),
      timezone: process.env.APP_DEFAULT_TIMEZONE ?? 'Asia/Tehran',
    };
  }

  @Get('api-keys')
  @Roles(UserRole.ORG_ADMIN)
  @ApiBearerAuth('BearerAuth')
  @ApiOperation({ summary: 'List tenant API keys for third-party integrations' })
  listApiKeys() {
    return this.authService.listApiKeys();
  }

  @Post('api-keys')
  @Roles(UserRole.ORG_ADMIN)
  @ApiBearerAuth('BearerAuth')
  @ApiOperation({ summary: 'Create a scoped tenant API key (plaintext returned once)' })
  createApiKey(@Body() dto: CreateApiKeyDto) {
    return this.authService.createApiKey(dto);
  }

  @Delete('api-keys/:id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiBearerAuth('BearerAuth')
  @ApiOperation({ summary: 'Revoke a tenant API key' })
  revokeApiKey(@Param('id') id: string) {
    return this.authService.revokeApiKey(id);
  }
}
