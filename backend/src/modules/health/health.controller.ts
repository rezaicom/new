import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/tenant/auth.decorators';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  @ApiOperation({ summary: 'Service liveness and server UTC timestamp' })
  check() {
    return {
      status: 'ok',
      service: 'parto-guard-backend',
      serverTimeUtc: new Date().toISOString(),
      serverEpochMs: Date.now(),
      timezone: process.env.APP_DEFAULT_TIMEZONE ?? 'Asia/Tehran',
    };
  }
}
