import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { NotificationKind } from '@repo/contracts';
import {
  NOTIFICATION_JOBS,
  NOTIFICATIONS_QUEUE,
} from './notifications.constants';

export interface News {
  readonly kind: NotificationKind;
  readonly organizationId: string;
  /** Who it is for. */
  readonly userId: string;
  readonly title: string;
  readonly body: string;
  /** Page in the web app, for example "/goals". */
  readonly link: string;
  /**
   * Names the event, for example `goal:<id>`. The same event for the same
   * person is sent once, however often this is called.
   */
  readonly eventKey: string;
}

/**
 * The one way for a feature to tell somebody something. Call it after the
 * change is committed.
 */
@Injectable()
export class NotifierService {
  private readonly logger = new Logger(NotifierService.name);

  constructor(
    @InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue: Queue,
  ) {}

  /** Never throws: the change it tells about has already happened. */
  async notify(...news: readonly News[]): Promise<void> {
    if (news.length === 0) return;
    try {
      await this.queue.addBulk(
        news.map((data) => ({ name: NOTIFICATION_JOBS.DELIVER, data })),
      );
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      this.logger.warn(`Could not queue ${news[0]!.kind}: ${message}`);
    }
  }
}
