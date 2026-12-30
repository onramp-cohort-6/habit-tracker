import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { PushModule } from '../push/push.module';
import { DailyRemindersService } from './daily-reminders.service';
import { NotificationDeliveryService } from './notification-delivery.service';
import { NotificationScheduleProcessor } from './notification-schedule.processor';
import { NotificationStreamService } from './notification-stream.service';
import { NOTIFICATION_SCHEDULE_QUEUE } from './notifications.constants';
import { NotificationsController } from './notifications.controller';
import { NotificationsProcessor } from './notifications.processor';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [
    AuthModule,
    MailModule,
    PushModule,
    BullModule.registerQueue({
      name: NOTIFICATION_SCHEDULE_QUEUE,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: true,
        removeOnFail: { age: 24 * 60 * 60 },
      },
    }),
  ],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationStreamService,
    NotificationDeliveryService,
    NotificationsProcessor,
    DailyRemindersService,
    NotificationScheduleProcessor,
  ],
})
export class NotificationsModule {}
