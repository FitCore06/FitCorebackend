import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { HqGuard } from './hq.guard.js';
import { PlatformController } from './platform.controller.js';
import { PlatformService } from './platform.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [PlatformController],
  providers: [PlatformService, HqGuard],
})
export class PlatformModule {}
