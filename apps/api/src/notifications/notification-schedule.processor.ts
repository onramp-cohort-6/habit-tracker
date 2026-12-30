import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { DailyRemindersService } from './daily-reminders.service';
import { NotificationDeliveryService } from './notification-delivery.service';
import {
  NOTIFICATION_SCHEDULE_QUEUE,
  NOTIFICATION_SCHEDULES,
} from './notifications.constants';

/** Reminders every 15 minutes, and the nightly clean-up. */
@Processor(NOTIFICATION_SCHEDULE_QUEUE, {
  autorun: process.env.NODE_ENV !== 'test',
})
export class NotificationScheduleProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(NotificationScheduleProcessor.name);

  constructor(
    private readonly reminders: DailyRemindersService,
    private readonly delivery: NotificationDeliveryService,
    @InjectQueue(NOTIFICATION_SCHEDULE_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV !== 'test') await this.register();
  }

  async register(): Promise<void> {
    for (const { id, pattern } of Object.values(NOTIFICATION_SCHEDULES)) {
      await this.queue.upsertJobScheduler(
        id,
        { pattern, tz: 'UTC' },
        { name: id, data: {} },
      );
    }
    this.logger.log('Daily reminders are checked every 15 minutes');
  }

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case NOTIFICATION_SCHEDULES.REMINDERS.id:
        await this.reminders.sendDue(new Date());
        break;
      case NOTIFICATION_SCHEDULES.CLEANUP.id:
        await this.delivery.deleteOld();
        break;
      default:
        this.logger.warn(`Unknown job type: ${job.name}`);
    }
  }
}
