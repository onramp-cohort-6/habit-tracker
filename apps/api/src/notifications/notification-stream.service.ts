import {
  Inject,
  Injectable,
  Logger,
  type MessageEvent,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';
import {
  catchError,
  defer,
  distinct,
  exhaustMap,
  filter,
  interval,
  map,
  merge,
  mergeMap,
  type Observable,
  of,
  startWith,
  Subject,
  takeUntil,
} from 'rxjs';
import { z } from 'zod';
import type { User } from '@repo/db';
import { notificationResponseSchema } from '@repo/contracts';
import { SessionService } from '../auth/session.service';
import { NOTIFICATIONS_CHANNEL } from './notifications.constants';
import { NotificationsService } from './notifications.service';

const HEARTBEAT_MS = 25_000;
const SESSION_CHECK_MS = 60_000;
const RECONNECT_MS = 3_000;

const liveNewsSchema = z.object({
  userId: z.string(),
  notification: notificationResponseSchema,
});
type LiveNews = z.infer<typeof liveNewsSchema>;

/**
 * Live news for open browsers. Redis carries it, because the queue job can run
 * in another API process than the one the browser is connected to.
 */
@Injectable()
export class NotificationStreamService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationStreamService.name);
  private readonly news$ = new Subject<LiveNews>();
  private readonly closing$ = new Subject<void>();
  private subscriber: Redis | undefined;

  constructor(
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
    private readonly notifications: NotificationsService,
    private readonly sessions: SessionService,
  ) {}

  async onModuleInit(): Promise<void> {
    // A subscribed connection can do nothing else, so it needs its own
    this.subscriber = this.redis.duplicate();
    this.subscriber.on('error', (error: Error) =>
      this.logger.warn(`Live news connection: ${error.message}`),
    );
    this.subscriber.on('message', (_channel: string, message: string) =>
      this.receive(message),
    );
    await this.subscriber.subscribe(NOTIFICATIONS_CHANNEL);
  }

  /** Ends open streams first: the server waits for them before it stops. */
  onModuleDestroy(): void {
    this.closing$.next();
    this.subscriber?.disconnect();
  }

  async publish(news: LiveNews): Promise<void> {
    await this.redis.publish(NOTIFICATIONS_CHANNEL, JSON.stringify(news));
  }

  /**
   * One browser's stream. `lastEventId` is sent by the browser after a lost
   * connection, and brings what it missed.
   */
  async open(
    user: User,
    sessionId: string,
    lastEventId: string | undefined,
  ): Promise<Observable<MessageEvent>> {
    const organizationIds =
      await this.notifications.visibleOrganizationIds(user);

    const live$ = this.news$.pipe(
      filter(
        (news) =>
          news.userId === user.id &&
          organizationIds.includes(news.notification.organizationId),
      ),
      map((news) => news.notification),
    );
    const missed$ = defer(() =>
      lastEventId
        ? this.notifications.listMissed(user, lastEventId)
        : Promise.resolve([]),
    ).pipe(mergeMap((missed) => missed));
    const heartbeat$ = interval(HEARTBEAT_MS).pipe(
      map((): MessageEvent => ({ type: 'ping', data: 'ping' })),
    );

    // Live first: news that arrives while the missed ones load is not lost
    const news$ = merge(live$, missed$).pipe(
      distinct((notification) => notification.id),
      map((notification): MessageEvent => ({
        id: notification.id,
        type: 'notification',
        data: notification,
      })),
    );
    return merge(news$, heartbeat$).pipe(
      startWith<MessageEvent>({
        type: 'ready',
        data: 'ready',
        retry: RECONNECT_MS,
      }),
      takeUntil(
        merge(
          this.closing$,
          this.accessChanged(sessionId, user, organizationIds),
        ),
      ),
    );
  }

  /**
   * The guard ran only when the stream opened. After a sign-out, a workspace
   * switch or leaving an organization, end it: the browser connects again, and
   * the guard decides.
   */
  private accessChanged(
    sessionId: string,
    user: User,
    organizationIds: readonly string[],
  ): Observable<boolean> {
    const isUnchanged = async (): Promise<boolean> => {
      const current = await this.sessions.validateSession(sessionId);
      if (!current || current.role !== user.role) return false;
      const ids = await this.notifications.visibleOrganizationIds(current);
      return ids.join() === organizationIds.join();
    };
    return interval(SESSION_CHECK_MS).pipe(
      exhaustMap(() => defer(isUnchanged).pipe(catchError(() => of(false)))),
      filter((unchanged) => !unchanged),
    );
  }

  private receive(message: string): void {
    try {
      this.news$.next(liveNewsSchema.parse(JSON.parse(message)));
    } catch {
      this.logger.warn('Ignored a live message that is not a notification');
    }
  }
}
