import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/tenant/roles.guard';
import { WebhooksService } from './webhooks.service';
import { CreateWebhookDto, UpdateWebhookDto } from './dto/webhook.dto';

@ApiTags('Webhooks & Feature Flags')
@ApiBearerAuth('BearerAuth')
@ApiSecurity('ApiKeyAuth')
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Get()
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'List tenant outbound webhooks' })
  list() {
    return this.webhooksService.list();
  }

  @Post()
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Register an outbound webhook (returns HMAC signing secret once)' })
  create(@Body() dto: CreateWebhookDto) {
    return this.webhooksService.create(dto);
  }

  @Patch(':id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Update outbound webhook target, events, or retry configuration' })
  update(@Param('id') id: string, @Body() dto: UpdateWebhookDto) {
    return this.webhooksService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Delete an outbound webhook' })
  remove(@Param('id') id: string) {
    return this.webhooksService.remove(id);
  }

  @Get(':id/deliveries')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Inspect webhook delivery logs and retry history' })
  deliveries(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.webhooksService.listDeliveries(id, limit ? Number(limit) : 50);
  }

  @Post(':id/test')
  @Roles(UserRole.ORG_ADMIN)
  @ApiOperation({ summary: 'Enqueue a signed test webhook event for connectivity verification' })
  test(@Param('id') id: string) {
    return this.webhooksService.sendTestEvent(id);
  }
}
