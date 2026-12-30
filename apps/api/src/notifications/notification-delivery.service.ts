import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { Notification } from '@repo/db';
import type { SendNotificationJobData } from '../mail/mail.processor';
import { MAIL_JOBS, MAIL_QUEUE } from '../mail/mail.constants';
import { jobTenantContext, PrismaService } from '../database/prisma.service';
import { PushDevicesService } from '../push/push-devices.service';
import { isQuietTime, localMinutes } from './local-time';
import {
  toNotificationResponse,
  toPreferencesResponse,
} from './notification-mapper';
import { NOTIFICATION_KEEP_DAYS } from './notifications.constants';
import { NotificationStreamService } from './notification-stream.service';
import type { News } from './notifier.service';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Saves news, then sends it to the channels the person chose. */
@Injectable()
export class NotificationDeliveryService {
  private readonly logger = new Logger(NotificationDeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stream: NotificationStreamService,
    private readonly pushDevices: PushDevicesService,
    @InjectQueue(MAIL_QUEUE) private readonly mailQueue: Queue,
  ) {}

  protected now(): Date {
    return new Date();
  }

  async deliver({ eventKey, ...news }: News): Promise<void> {
    const scope = { organizationId: news.organizationId, userId: news.userId };
    const tenant = jobTenantContext(scope.organizationId, scope.userId);
    const dedupeKey = `${news.kind}:${scope.organizationId}:${scope.userId}:${eventKey}`;

    const saved = await this.prisma.withTenantContext(tenant, async (tx) => {
      const membership = await tx.organizationMembership.findFirst({
        where: { ...scope, status: 'ACTIVE' },
        select: {
          user: { select: { email: true, name: true, timezone: true } },
        },
      });
      // Left the organization, or deleted, since the news was queued
      if (!membership) return null;

      const preferences = toPreferencesResponse(
        await tx.notificationPreference.findFirst({ where: scope }),
      );
      const channels = preferences.channels[news.kind];
      const isQuiet = isQuietTime(
        localMinutes(this.now(), membership.user.timezone || 'UTC'),
        preferences.quietFrom,
        preferences.quietUntil,
      );
      await tx.notification.createMany({
        data: { ...news, dedupeKey, isSilent: isQuiet || !channels.browser },
        skipDuplicates: true,
      });
      const row = await tx.notification.findFirst({
        where: { ...scope, dedupeKey },
      });
      return { row, channels, isQuiet, user: membership.user };
    });

    // `deliveredAt` is set last: a retry after a crash finishes the work, and
    // the same news queued twice stops here
    if (!saved?.row || saved.row.deliveredAt) return;
    const { row, channels, isQuiet, user } = saved;

    await this.stream.publish({
      userId: row.userId,
      notification: toNotificationResponse(row),
    });
    if (channels.email && !isQuiet) {
      await this.queueEmail(row, user);
    }
    if (channels.phone && !isQuiet) {
      await this.pushDevices.queueNews(row);
    }

    await this.prisma.withTenantContext(tenant, (tx) =>
      tx.notification.updateMany({
        where: { ...scope, id: row.id },
        data: { deliveredAt: this.now() },
      }),
    );
  }

  /** Runs outside the tenant role on purpose: it only deletes by age. */
  async deleteOld(): Promise<number> {
    const before = new Date(
      this.now().getTime() - NOTIFICATION_KEEP_DAYS * MS_PER_DAY,
    );
    const { count } = await this.prisma.notification.deleteMany({
      where: { createdAt: { lt: before } },
    });
    this.logger.log(`Deleted ${count} old notifications`);
    return count;
  }

  private async queueEmail(
    row: Notification,
    user: { email: string; name: string },
  ): Promise<void> {
    const data: SendNotificationJobData = {
      email: user.email,
      userName: user.name,
      title: row.title,
      body: row.body,
      url: `${process.env.APP_URL}${row.link}`,
      settingsUrl: `${process.env.APP_URL}/settings`,
    };
    // The job id stops a second email when this step is retried
    await this.mailQueue.add(MAIL_JOBS.SEND_NOTIFICATION, data, {
      jobId: `notification-${row.id}`,
      removeOnComplete: { age: 60 * 60 },
    });
  }
}
