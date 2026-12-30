import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { NOTIFICATIONS_QUEUE } from './notifications.constants';
import { NotificationDeliveryService } from './notification-delivery.service';
import type { News } from './notifier.service';

@Processor(NOTIFICATIONS_QUEUE, { concurrency: 5 })
export class NotificationsProcessor extends WorkerHost {
  constructor(private readonly delivery: NotificationDeliveryService) {
    super();
  }

  async process(job: Job<News>): Promise<void> {
    await this.delivery.deliver(job.data);
  }
}
