import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { get as httpGet } from 'http';
import type { AddressInfo, Server } from 'net';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import { createDefaultLifeAreas, type User, type UserRole } from '@repo/db';
import {
  notificationListResponseSchema,
  notificationPreferencesResponseSchema,
  type NotificationResponse,
} from '@repo/contracts';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { SESSION_COOKIE_NAME } from '../src/auth/session.constants';
import { SessionService } from '../src/auth/session.service';
import { localDateFor } from '../src/dashboard';
import { PrismaService } from '../src/database/prisma.service';
import { MAIL_JOBS, MAIL_QUEUE } from '../src/mail/mail.constants';
import { DailyRemindersService } from '../src/notifications/daily-reminders.service';
import { NotificationDeliveryService } from '../src/notifications/notification-delivery.service';
import { NotificationStreamService } from '../src/notifications/notification-stream.service';
import type { News } from '../src/notifications/notifier.service';

interface StreamEvent {
  id?: string;
  type?: string;
  data?: string;
}

async function until<T>(
  read: () => T | undefined | Promise<T | undefined>,
): Promise<T> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const value = await read();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Nothing arrived within 5 seconds');
}

jest.setTimeout(30_000);

// Needs Postgres and Redis: run `npm run services:init` first
describe('Notifications (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let delivery: NotificationDeliveryService;
  let mailAdd: jest.SpyInstance;
  let port: number;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const closers: (() => void)[] = [];

  async function person(name: string, organizationId: string | null) {
    const user = await prisma.user.create({
      data: {
        name,
        email: `e2e-notify-${userIds.length}-${runId}@example.com`,
        isConfirmed: true,
        organizationId,
      },
    });
    userIds.push(user.id);
    return user;
  }
  const join = (userId: string, organizationId: string, role: UserRole) =>
    prisma.organizationMembership.create({
      data: { userId, organizationId, role },
    });
  async function organization(label: string) {
    const admin = await person(`${label} Admin`, null);
    const org = await prisma.organization.create({
      data: {
        name: `${label} ${runId}`,
        slug: `e2e-notify-${label}-${runId}`,
        status: 'ACTIVE',
        createdById: admin.id,
      },
    });
    orgIds.push(org.id);
    await join(admin.id, org.id, 'ORG_ADMIN');
    await createDefaultLifeAreas(prisma, org.id);
    return { org, admin };
  }
  async function staffOrMember(
    name: string,
    organizationId: string,
    role: UserRole,
  ) {
    const user = await person(name, organizationId);
    await join(user.id, organizationId, role);
    return user;
  }
  const signIn = async (userId: string, organizationId?: string) =>
    `${SESSION_COOKIE_NAME}=${await sessions.createSession(userId, organizationId)}`;

  const api = (
    method: 'get' | 'post' | 'put' | 'patch',
    path: string,
    cookie: string,
  ) => request(app.getHttpServer())[method](path).set('Cookie', cookie);
  const listOf = async (cookie: string, query = '') =>
    notificationListResponseSchema.parse(
      (await api('get', `/notifications${query}`, cookie).expect(200)).body,
    );

  /** A browser's live connection. */
  function openStream(cookie: string, lastEventId?: string) {
    const events: StreamEvent[] = [];
    let status: number | undefined;
    let isEnded = false;
    const call = httpGet(
      {
        port,
        path: '/notifications/stream',
        agent: false,
        headers: {
          Cookie: cookie,
          ...(lastEventId ? { 'Last-Event-ID': lastEventId } : {}),
        },
      },
      (response) => {
        status = response.statusCode;
        let buffer = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          buffer += chunk;
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop()!;
          for (const block of blocks) {
            const event: Record<string, string> = {};
            for (const line of block.split('\n')) {
              const at = line.indexOf(': ');
              if (at > 0) event[line.slice(0, at)] = line.slice(at + 2);
            }
            events.push({ id: event.id, type: event.event, data: event.data });
          }
        });
        response.on('end', () => (isEnded = true));
      },
    );
    call.on('error', () => (isEnded = true));
    closers.push(() => call.destroy());
    return {
      news: () => events.filter((event) => event.type === 'notification'),
      ready: () => until(() => events.find((event) => event.type === 'ready')),
      status: () => until(() => status),
      ended: () => until(() => isEnded || undefined),
    };
  }

  const newsFor = (
    user: User,
    organizationId: string,
    eventKey: string,
    overrides: Partial<News> = {},
  ): News => ({
    kind: 'IDEAS_READY',
    organizationId,
    userId: user.id,
    title: `News ${eventKey}`,
    body: 'Body',
    link: '/suggestions',
    eventKey,
    ...overrides,
  });

  let acme: Awaited<ReturnType<typeof organization>>;
  let other: Awaited<ReturnType<typeof organization>>;
  let coach: User;
  let maya: User;
  let omar: User;
  let coachCookie: string;
  let mayaCookie: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.listen(0);
    port = ((app.getHttpServer() as unknown as Server).address() as AddressInfo)
      .port;
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    delivery = app.get(NotificationDeliveryService);
    mailAdd = jest
      .spyOn(app.get<Queue>(getQueueToken(MAIL_QUEUE)), 'add')
      .mockResolvedValue({} as never);

    acme = await organization('acme');
    other = await organization('other');
    coach = await staffOrMember('Cora Coach', acme.org.id, 'COACH');
    maya = await staffOrMember('Maya', acme.org.id, 'MEMBER');
    omar = await staffOrMember('Omar', acme.org.id, 'MEMBER');
    await join(maya.id, other.org.id, 'MEMBER');
    await prisma.coachMemberAssignment.create({
      data: {
        organizationId: acme.org.id,
        coachId: coach.id,
        memberId: maya.id,
      },
    });
    coachCookie = await signIn(coach.id);
    mayaCookie = await signIn(maya.id, acme.org.id);
  });

  beforeEach(async () => {
    mailAdd.mockClear();
    await prisma.notification.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.notificationPreference.deleteMany({
      where: { userId: { in: userIds } },
    });
  });

  afterAll(async () => {
    closers.forEach((close) => close());
    await Promise.all(userIds.map((id) => sessions.deleteAllUserSessions(id)));
    await prisma.organizationMembership.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it("brings a coach's new goal to the member's open browser, and to email", async () => {
    // Maya looks at another workspace: the news still reaches them
    const stream = openStream(await signIn(maya.id, other.org.id));
    await stream.ready();

    await api('post', `/coach/members/${maya.id}/goals`, coachCookie)
      .send({ title: 'Move more' })
      .expect(201);

    const event = await until(() => stream.news()[0]);
    const news = JSON.parse(event.data!) as NotificationResponse;
    expect(event.id).toBe(news.id);
    expect(news).toMatchObject({
      kind: 'COACH_UPDATE',
      title: 'Cora Coach gave you a new goal',
      body: 'Move more',
      link: '/goals',
      isSilent: false,
      readAt: null,
    });
    const { notifications } = await listOf(mayaCookie);
    expect(notifications.map((n) => n.id)).toEqual([news.id]);
    await until(() => mailAdd.mock.calls[0] as unknown);
    expect(mailAdd).toHaveBeenCalledWith(
      MAIL_JOBS.SEND_NOTIFICATION,
      expect.objectContaining({ email: maya.email, body: 'Move more' }),
      expect.objectContaining({ jobId: `notification-${news.id}` }),
    );
  });

  it('sends the same event once, also when it is queued again', async () => {
    const news = newsFor(maya, acme.org.id, 'same', { kind: 'VOUCHER' });
    await Promise.all([delivery.deliver(news), delivery.deliver(news)]);
    mailAdd.mockClear();
    await delivery.deliver(news);

    expect((await listOf(mayaCookie)).notifications).toHaveLength(1);
    expect(mailAdd).not.toHaveBeenCalled();
  });

  it('finishes the work when a retry follows a crash', async () => {
    const news = newsFor(maya, acme.org.id, 'crash', { kind: 'VOUCHER' });
    mailAdd.mockRejectedValueOnce(new Error('Redis is gone'));
    await expect(delivery.deliver(news)).rejects.toThrow('Redis is gone');
    await delivery.deliver(news);

    expect(mailAdd).toHaveBeenCalledTimes(2);
    expect((await listOf(mayaCookie)).notifications).toHaveLength(1);
  });

  it('sends what was missed after a lost connection', async () => {
    await delivery.deliver(newsFor(maya, acme.org.id, 'seen'));
    const [seen] = (await listOf(mayaCookie)).notifications;
    await delivery.deliver(newsFor(maya, acme.org.id, 'missed-1'));
    await delivery.deliver(newsFor(maya, acme.org.id, 'missed-2'));

    const stream = openStream(mayaCookie, seen!.id);
    await until(() => stream.news()[1]);
    await delivery.deliver(newsFor(maya, acme.org.id, 'live'));
    await until(() => stream.news()[2]);

    const titles = stream
      .news()
      .map((e) => (JSON.parse(e.data!) as NotificationResponse).title);
    expect(titles).toEqual(['News missed-1', 'News missed-2', 'News live']);
  });

  it("never shows, streams or changes another person's news", async () => {
    const omarCookie = await signIn(omar.id);
    const adminCookie = await signIn(acme.admin.id);
    const streams = [omarCookie, coachCookie, adminCookie].map((cookie) =>
      openStream(cookie),
    );
    await Promise.all(streams.map((stream) => stream.ready()));
    const own = openStream(mayaCookie);
    await own.ready();

    await delivery.deliver(newsFor(maya, acme.org.id, 'private'));
    await until(() => own.news()[0]);
    const [mine] = (await listOf(mayaCookie)).notifications;

    for (const stream of streams) expect(stream.news()).toEqual([]);
    for (const cookie of [omarCookie, coachCookie, adminCookie]) {
      expect((await listOf(cookie)).notifications).toEqual([]);
      await api('patch', `/notifications/${mine!.id}/read`, cookie).expect(404);
      await api('post', '/notifications/read-all', cookie).expect(200);
    }
    const count = await api('get', '/notifications/unread-count', mayaCookie);
    expect(count.body).toEqual({ unreadCount: 1 });

    // The database refuses too, when a query forgets its filter
    for (const user of [
      { id: omar.id, organizationId: acme.org.id, role: 'MEMBER' as const },
      { id: coach.id, organizationId: acme.org.id, role: 'COACH' as const },
      { id: maya.id, organizationId: other.org.id, role: 'MEMBER' as const },
    ]) {
      const rows = await prisma.withTenantContext(user, (tx) =>
        tx.notification.findMany(),
      );
      expect(rows).toEqual([]);
    }
  });

  it('refuses the stream without a session', async () => {
    expect(await openStream('none=1').status()).toBe(401);
  });

  it('lists by page and by kind, and marks one and all as read', async () => {
    for (const key of ['1', '2', '3']) {
      await delivery.deliver(newsFor(maya, acme.org.id, key));
    }
    await delivery.deliver(
      newsFor(maya, other.org.id, '4', { kind: 'WEEKLY_INSIGHT' }),
    );
    const titles = (page: { notifications: NotificationResponse[] }) =>
      page.notifications.map((n) => n.title);

    const first = await listOf(mayaCookie, '?limit=3');
    expect(titles(first)).toEqual(['News 4', 'News 3', 'News 2']);
    const second = await listOf(
      mayaCookie,
      `?limit=3&cursor=${first.nextCursor}`,
    );
    expect(titles(second)).toEqual(['News 1']);
    expect(second.nextCursor).toBeNull();
    expect(titles(await listOf(mayaCookie, '?kind=WEEKLY_INSIGHT'))).toEqual([
      'News 4',
    ]);
    expect(
      titles(await listOf(mayaCookie, '?kind=WEEKLY_INSIGHT&kind=IDEAS_READY')),
    ).toHaveLength(4);
    await api('get', '/notifications?kind=NOPE', mayaCookie).expect(400);

    // From the other organization, to prove the write goes to the right one
    const id = first.notifications[0]!.id;
    await api('patch', `/notifications/${id}/read`, mayaCookie).expect(200);
    expect(titles(await listOf(mayaCookie, '?unread=true'))).toEqual([
      'News 3',
      'News 2',
      'News 1',
    ]);
    const all = await api('post', '/notifications/read-all', mayaCookie);
    expect(all.body).toEqual({ unreadCount: 0 });
  });

  it('follows the settings: no email, silent in quiet hours', async () => {
    const defaults = notificationPreferencesResponseSchema.parse(
      (await api('get', '/notifications/preferences', mayaCookie)).body,
    );
    expect(defaults).toMatchObject({ reminderAt: null, quietFrom: null });

    const save = (changes: object) =>
      api('put', '/notifications/preferences', mayaCookie).send({
        ...defaults,
        ...changes,
      });
    await save({ quietFrom: '21:00' }).expect(400);
    await save({ reminderAt: '25:00' }).expect(400);

    await save({
      tone: 'DROP',
      bellStyle: 'DOT',
      channels: {
        ...defaults.channels,
        VOUCHER: { browser: false, email: false, phone: false },
      },
    }).expect(200);
    const voucher = (key: string) =>
      newsFor(maya, acme.org.id, key, { kind: 'VOUCHER' });
    await delivery.deliver(voucher('switched-off'));
    expect(mailAdd).not.toHaveBeenCalled();
    expect((await listOf(mayaCookie)).notifications[0]).toMatchObject({
      title: 'News switched-off',
      isSilent: true,
    });

    // Quiet all day but one minute that is not now
    const hour = (new Date().getUTCHours() + 12) % 24;
    const clock = String(hour).padStart(2, '0');
    await save({
      quietFrom: `${clock}:01`,
      quietUntil: `${clock}:00`,
    }).expect(200);
    await delivery.deliver(voucher('quiet'));
    expect(mailAdd).not.toHaveBeenCalled();
    expect((await listOf(mayaCookie)).notifications[0]!.isSilent).toBe(true);
  });

  it('sends one daily reminder at the local time, only with open habits', async () => {
    const reminders = app.get(DailyRemindersService);
    const area = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId: acme.org.id, key: 'health' },
    });
    await prisma.user.update({
      where: { id: maya.id },
      data: { timezone: 'Asia/Beirut' },
    });
    await prisma.notificationPreference.create({
      data: {
        userId: maya.id,
        organizationId: acme.org.id,
        channels: {},
        reminderAt: '19:00',
      },
    });
    const remindersOf = async () =>
      (await listOf(mayaCookie, '?kind=DAILY_REMINDER')).notifications;
    const today = localDateFor(new Date(), 'UTC');
    // 19:00 in Beirut, in winter and in summer time
    const local = [16, 17]
      .map((hour) => new Date(`${today}T${hour}:00:00Z`))
      .find(
        (date) =>
          date.toLocaleTimeString('en-GB', {
            timeZone: 'Asia/Beirut',
            hour: '2-digit',
          }) === '19',
      )!;
    const later = (minutes: number) =>
      new Date(local.getTime() + minutes * 60_000);

    await reminders.sendDue(local);
    const habit = await prisma.habit.create({
      data: {
        organizationId: acme.org.id,
        userId: maya.id,
        lifeAreaId: area.id,
        title: 'Walk',
      },
    });
    await reminders.sendDue(later(-15));
    await reminders.sendDue(later(0));
    await reminders.sendDue(later(15));
    await reminders.sendDue(later(30));

    const [reminder] = await until(async () => {
      const rows = await remindersOf();
      return rows.length > 0 ? rows : undefined;
    });
    expect(reminder).toMatchObject({
      title: 'One habit is still open today',
      link: '/today',
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await remindersOf()).toHaveLength(1);
    await prisma.habit.delete({ where: { id: habit.id } });
  });

  it('tells the coach when a member joins with their invite', async () => {
    const invite = await api('post', '/organizations/invites', coachCookie)
      .send({ targetRole: 'MEMBER' })
      .expect(201);
    const token = new URL(
      (invite.body as { inviteUrl: string }).inviteUrl,
    ).searchParams.get('invite');
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Nour',
        email: `e2e-notify-new-${runId}@example.com`,
        inviteToken: token,
      })
      .expect(201);
    const nour = await prisma.user.findUniqueOrThrow({
      where: { email: `e2e-notify-new-${runId}@example.com` },
    });
    userIds.push(nour.id);

    const news = await until(
      async () => (await listOf(coachCookie)).notifications[0],
    );
    expect(news).toMatchObject({
      kind: 'MEMBER_JOINED',
      title: 'Nour joined',
      link: `/coach/members/${nour.id}`,
    });
  });

  it('deletes news after 30 days', async () => {
    await delivery.deliver(newsFor(maya, acme.org.id, 'old'));
    await delivery.deliver(newsFor(maya, acme.org.id, 'new'));
    await prisma.notification.updateMany({
      where: { userId: maya.id, title: 'News old' },
      data: { createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) },
    });
    await delivery.deleteOld();
    expect((await listOf(mayaCookie)).notifications).toHaveLength(1);
  });

  it('ends open streams when the server stops', async () => {
    const stream = openStream(mayaCookie);
    await stream.ready();
    app.get(NotificationStreamService).onModuleDestroy();
    await stream.ended();
  });
});
