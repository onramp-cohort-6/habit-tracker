import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import type { Notification } from '@repo/db';
import type {
  PushDeviceCreateRequest,
  PushDeviceResponse,
  PushMessage,
  PushPublicKeyResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { PushSenderService } from './push-sender.service';
import {
  MAX_DEVICES,
  PUSH_JOBS,
  PUSH_QUEUE,
  PUSH_TEXTS,
  isPushService,
} from './push.constants';

export interface SendPushJobData {
  readonly deviceId: string;
  /** The device can change hands between queueing and sending. */
  readonly userId: string;
  readonly message: PushMessage;
}

/**
 * Phones and computers that receive news while Cadence is closed. A device
 * belongs to a session, so signing out (also "everywhere", or after a new
 * password) deletes it with the session.
 */
@Injectable()
export class PushDevicesService {
  private readonly logger = new Logger(PushDevicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: PushSenderService,
    @InjectQueue(PUSH_QUEUE) private readonly queue: Queue,
  ) {}

  protected now(): Date {
    return new Date();
  }

  getPublicKey(): PushPublicKeyResponse {
    return { publicKey: this.sender.publicKey };
  }

  /** Saving the same browser again moves it to the person signed in now. */
  async add(
    userId: string,
    sessionId: string,
    { endpoint, keys }: PushDeviceCreateRequest,
  ): Promise<PushDeviceResponse> {
    if (this.sender.publicKey === null) {
      throw new NotFoundException('Phone notifications are not available');
    }
    if (!isPushService(endpoint)) {
      throw new BadRequestException('This browser is not supported');
    }
    const owner = { userId, sessionId, p256dh: keys.p256dh, auth: keys.auth };
    const { id } = await this.prisma.pushDevice.upsert({
      where: { endpoint },
      create: { ...owner, endpoint, lastUsedAt: this.now() },
      update: { ...owner, lastUsedAt: this.now() },
      select: { id: true },
    });

    const extra = await this.prisma.pushDevice.findMany({
      where: { userId },
      orderBy: { lastUsedAt: 'desc' },
      skip: MAX_DEVICES,
      select: { id: true },
    });
    if (extra.length > 0) {
      await this.prisma.pushDevice.deleteMany({
        where: { userId, id: { in: extra.map((device) => device.id) } },
      });
    }
    return { id };
  }

  /** Also fine when the device is already gone. */
  async remove(userId: string, id: string): Promise<void> {
    await this.prisma.pushDevice.deleteMany({ where: { id, userId } });
  }

  /** One job for each device, so one slow phone never holds up the others. */
  async queueNews(
    news: Pick<Notification, 'id' | 'userId' | 'kind' | 'link'>,
  ): Promise<void> {
    if (this.sender.publicKey === null) return;
    const devices = await this.prisma.pushDevice.findMany({
      where: {
        userId: news.userId,
        session: { expiresAt: { gt: this.now() } },
      },
      select: { id: true },
    });
    const message: PushMessage = {
      id: news.id,
      kind: news.kind,
      title: 'Cadence',
      body: PUSH_TEXTS[news.kind],
      link: news.link,
    };
    await this.queue.addBulk(
      devices.map(({ id: deviceId }) => ({
        name: PUSH_JOBS.SEND,
        data: {
          deviceId,
          userId: news.userId,
          message,
        } satisfies SendPushJobData,
        // The job id stops a second alert when the news is retried
        opts: { jobId: `push-${news.id}-${deviceId}` },
      })),
    );
  }

  async send({ deviceId, userId, message }: SendPushJobData): Promise<void> {
    const device = await this.prisma.pushDevice.findFirst({
      where: {
        id: deviceId,
        userId,
        session: { expiresAt: { gt: this.now() } },
      },
    });
    // Signed out since the news was queued
    if (!device) return;

    const result = await this.sender.send(device, message);
    if (result === 'GONE') {
      // Only this address: the browser may have saved a new one meanwhile
      await this.prisma.pushDevice.deleteMany({
        where: { id: deviceId, endpoint: device.endpoint },
      });
      this.logger.log(`Device ${deviceId} no longer wants news: deleted`);
    } else if (result === 'SENT') {
      await this.prisma.pushDevice.updateMany({
        where: { id: deviceId },
        data: { lastUsedAt: this.now() },
      });
    }
  }
}
