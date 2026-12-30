import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { MemberJoinedService } from './member-joined.service';
import { NOTIFICATIONS_QUEUE } from './notifications.constants';
import { NotifierService } from './notifier.service';

/**
 * Only the sending side, so any feature (AuthModule too) can use it without a
 * circular import. Delivery and the API are in NotificationsModule.
 */
@Global()
@Module({
  imports: [
    BullModule.registerQueue({
      name: NOTIFICATIONS_QUEUE,
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: true,
        removeOnFail: { age: 24 * 60 * 60 },
      },
    }),
  ],
  providers: [NotifierService, MemberJoinedService],
  exports: [NotifierService, MemberJoinedService],
})
export class NotifierModule {}
