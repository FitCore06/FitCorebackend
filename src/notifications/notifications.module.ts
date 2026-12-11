import { Module, forwardRef } from '@nestjs/common';
import { AutomationModule } from '../automation/automation.module.js';
import { ExpoPushService } from './expo-push.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [forwardRef(() => AutomationModule)],
  controllers: [NotificationsController],
  providers: [NotificationsService, ExpoPushService],
  exports: [NotificationsService, ExpoPushService],
})
export class NotificationsModule {}