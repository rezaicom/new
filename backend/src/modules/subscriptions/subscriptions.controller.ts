import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { Public } from '../../common/tenant/auth.decorators';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { LicenseService } from './license.service';
import { VerifyMarketReceiptDto } from './dto/subscription.dto';

@ApiTags('Subscriptions & Market Billing')
@Controller()
export class SubscriptionsController {
  constructor(
    private readonly licenseService: LicenseService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @Get('subscriptions/current')
  @Roles(UserRole.ORG_ADMIN, UserRole.SUPERVISOR)
  @ApiBearerAuth('BearerAuth')
  @ApiSecurity('ApiKeyAuth')
  @ApiOperation({ summary: 'Get active license limits, quota usage, and expiration date' })
  getCurrent() {
    return this.licenseService.getCurrentLicense(this.tenantContext.requireTenantId());
  }

  @Post('billing/verify/bazaar')
  @Roles(UserRole.ORG_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('BearerAuth')
  @ApiOperation({ summary: 'Verify Cafe Bazaar (Poolakey) subscription purchase token' })
  verifyBazaar(@Body() dto: VerifyMarketReceiptDto) {
    return this.licenseService.verifyMarketReceipt(this.tenantContext.requireTenantId(), {
      provider: 'CAFE_BAZAAR',
      ...dto,
    });
  }

  @Post('billing/verify/myket')
  @Roles(UserRole.ORG_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('BearerAuth')
  @ApiOperation({ summary: 'Verify Myket in-app subscription purchase token' })
  verifyMyket(@Body() dto: VerifyMarketReceiptDto) {
    return this.licenseService.verifyMarketReceipt(this.tenantContext.requireTenantId(), {
      provider: 'MYKET',
      ...dto,
    });
  }

  @Public()
  @Post('billing/webhooks/:provider')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Placeholder webhook receiver for Cafe Bazaar / Myket server-to-server billing notifications',
  })
  receiveMarketWebhook(
    @Param('provider') provider: string,
    @Body() payload: Record<string, unknown>,
  ) {
    return {
      accepted: true,
      provider: provider.toLowerCase(),
      receivedAtUtc: new Date().toISOString(),
      eventKeys: Object.keys(payload ?? {}),
    };
  }
}
