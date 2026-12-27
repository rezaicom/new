import { Module } from '@nestjs/common';
import { PatrolsController } from './patrols.controller';
import { PatrolsService } from './patrols.service';
import { WebhooksModule } from '../webhooks/webhooks.module';

@Module({
  imports: [WebhooksModule],
  controllers: [PatrolsController],
  providers: [PatrolsService],
  exports: [PatrolsService],
})
export class PatrolsModule {}
