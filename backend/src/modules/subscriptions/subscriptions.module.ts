import { Module } from '@nestjs/common';
import { LicenseService } from './license.service';
import { SubscriptionsController } from './subscriptions.controller';

@Module({
  controllers: [SubscriptionsController],
  providers: [LicenseService],
  exports: [LicenseService],
})
export class SubscriptionsModule {}
