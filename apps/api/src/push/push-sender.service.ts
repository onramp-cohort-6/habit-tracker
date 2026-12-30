import { Injectable, Logger } from '@nestjs/common';
import { sendNotification, WebPushError } from 'web-push';
import type { PushMessage } from '@repo/contracts';
import type { PushDevice } from '@repo/db';
import { PUSH_KEEP_SECONDS, PUSH_TIMEOUT_MS } from './push.constants';

/** GONE: the browser no longer wants news. REFUSED: trying again cannot help. */
export type PushResult = 'SENT' | 'GONE' | 'REFUSED';

/** Talks to the push services of the browsers. Without keys it is off. */
@Injectable()
export class PushSenderService {
  private readonly logger = new Logger(PushSenderService.name);

  /** Null when phone notifications are off. */
  get publicKey(): string | null {
    return this.vapid?.publicKey ?? null;
  }

  private get vapid() {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
    // Startup checks that these three are set together
    return VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT
      ? {
          publicKey: VAPID_PUBLIC_KEY,
          privateKey: VAPID_PRIVATE_KEY,
          subject: VAPID_SUBJECT,
        }
      : null;
  }

  /** Throws when trying again later can help. */
  async send(
    device: Pick<PushDevice, 'endpoint' | 'p256dh' | 'auth'>,
    message: PushMessage,
  ): Promise<PushResult> {
    const vapidDetails = this.vapid;
    if (!vapidDetails) return 'REFUSED';
    try {
      await sendNotification(
        {
          endpoint: device.endpoint,
          keys: { p256dh: device.p256dh, auth: device.auth },
        },
        JSON.stringify(message),
        { vapidDetails, TTL: PUSH_KEEP_SECONDS, timeout: PUSH_TIMEOUT_MS },
      );
      return 'SENT';
    } catch (cause) {
      const status = cause instanceof WebPushError ? cause.statusCode : null;
      if (status === 404 || status === 410) return 'GONE';
      if (status !== null && status < 500 && status !== 429) {
        // The endpoint is a secret address, so only its service is logged
        const { hostname } = new URL(device.endpoint);
        this.logger.warn(`${hostname} refused a notification: ${status}`);
        return 'REFUSED';
      }
      throw new Error(
        status === null
          ? 'Could not reach the push service'
          : `The push service answered ${status}`,
      );
    }
  }
}
