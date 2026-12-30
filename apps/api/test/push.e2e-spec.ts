import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createECDH, randomBytes, randomUUID } from 'crypto';
import type { User } from '@repo/db';
import {
  pushDeviceResponseSchema,
  type PushDeviceCreateRequest,
  type PushMessage,
} from '@repo/contracts';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { SESSION_COOKIE_NAME } from '../src/auth/session.constants';
import { SessionService } from '../src/auth/session.service';
import { PrismaService } from '../src/database/prisma.service';
import { NotificationDeliveryService } from '../src/notifications/notification-delivery.service';
import type { News } from '../src/notifications/notifier.service';
import {
  PushSenderService,
  type PushResult,
} from '../src/push/push-sender.service';

jest.setTimeout(30_000);

async function until(isDone: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await isDone()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Nothing arrived within 5 seconds');
}

// Needs Postgres and Redis: run `npm run services:init` first
describe('Phone notifications (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let delivery: NotificationDeliveryService;
  let organizationId: string;
  let maya: User;
  let omar: User;
  let publicKey: jest.SpyInstance;
  let send: jest.SpyInstance<
    Promise<PushResult>,
    [{ endpoint: string }, PushMessage]
  >;
  const runId = randomBytes(4).toString('hex');

  const signIn = async (user: User) =>
    `${SESSION_COOKIE_NAME}=${await sessions.createSession(user.id)}`;
  function browser(endpoint?: string): PushDeviceCreateRequest {
    const ecdh = createECDH('prime256v1');
    return {
      endpoint:
        endpoint ?? `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
      keys: {
        p256dh: ecdh.generateKeys('base64url'),
        auth: randomBytes(16).toString('base64url'),
      },
    };
  }
  const save = (cookie: string, body: PushDeviceCreateRequest) =>
    request(app.getHttpServer())
      .post('/push/devices')
      .set('Cookie', cookie)
      .send(body);
  const saved = async (cookie: string, body = browser()) => {
    const response = await save(cookie, body).expect(201);
    return { ...body, ...pushDeviceResponseSchema.parse(response.body) };
  };
  const newsFor = (user: User, overrides: Partial<News> = {}): News => ({
    kind: 'COACH_UPDATE',
    organizationId,
    userId: user.id,
    title: 'Cora gave you a new habit',
    body: 'Take my medicine',
    link: '/today',
    eventKey: randomUUID(),
    ...overrides,
  });
  const sentTo = () => send.mock.calls.map(([device]) => device.endpoint);
  const exists = async (id: string) =>
    (await prisma.pushDevice.count({ where: { id } })) === 1;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    delivery = app.get(NotificationDeliveryService);
    const sender = app.get(PushSenderService);
    publicKey = jest.spyOn(sender, 'publicKey', 'get');
    send = jest.spyOn(sender, 'send');

    const person = (name: string) =>
      prisma.user.create({
        data: {
          name,
          email: `e2e-push-${name}-${runId}@example.com`,
          isConfirmed: true,
        },
      });
    maya = await person('maya');
    omar = await person('omar');
    const org = await prisma.organization.create({
      data: {
        name: `Push ${runId}`,
        slug: `e2e-push-${runId}`,
        status: 'ACTIVE',
        createdById: maya.id,
      },
    });
    organizationId = org.id;
    await prisma.organizationMembership.createMany({
      data: [maya, omar].map(({ id: userId }) => ({
        userId,
        organizationId,
        role: 'MEMBER' as const,
      })),
    });
  });

  beforeEach(async () => {
    publicKey.mockReturnValue('public-key');
    send.mockReset().mockResolvedValue('SENT');
    await prisma.pushDevice.deleteMany({
      where: { userId: { in: [maya.id, omar.id] } },
    });
    await prisma.notificationPreference.deleteMany({
      where: { organizationId },
    });
  });

  afterAll(async () => {
    const userIds = [maya.id, omar.id];
    await Promise.all(userIds.map((id) => sessions.deleteAllUserSessions(id)));
    await prisma.organizationMembership.deleteMany({
      where: { organizationId },
    });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('sends every device of the person one alert, with no private words', async () => {
    const phone = await saved(await signIn(maya));
    const laptop = await saved(await signIn(maya));
    await saved(await signIn(omar));

    const news = newsFor(maya);
    await delivery.deliver(news);
    await delivery.deliver(news);
    await until(() => send.mock.calls.length >= 2);
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(sentTo().sort()).toEqual([phone.endpoint, laptop.endpoint].sort());
    const message = send.mock.calls[0]![1];
    expect(message).toMatchObject({
      kind: 'COACH_UPDATE',
      title: 'Cadence',
      body: 'You have news from your coach',
      link: '/today',
    });
    expect(JSON.stringify(message)).not.toMatch(/Cora|medicine/);
  });

  it('forgets the device on sign-out, and on sign-out everywhere', async () => {
    const cookie = await signIn(maya);
    const phone = await saved(cookie);
    const laptop = await saved(await signIn(maya));

    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', cookie)
      .expect(200);
    expect(await exists(phone.id)).toBe(false);
    expect(await exists(laptop.id)).toBe(true);

    await sessions.deleteAllUserSessions(maya.id);
    expect(await exists(laptop.id)).toBe(false);
  });

  it('sends nothing to a session that has ended by itself', async () => {
    const { id } = await saved(await signIn(maya));
    const device = await prisma.pushDevice.findUniqueOrThrow({ where: { id } });
    await prisma.session.update({
      where: { id: device.sessionId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const fresh = await saved(await signIn(maya));
    await delivery.deliver(newsFor(maya));
    await until(() => send.mock.calls.length > 0);
    expect(sentTo()).toEqual([fresh.endpoint]);
  });

  it('deletes a device that the push service no longer knows', async () => {
    const { id } = await saved(await signIn(maya));
    send.mockResolvedValue('GONE');
    await delivery.deliver(newsFor(maya));
    await until(async () => !(await exists(id)));
  });

  it('gives a shared browser to the person who signed in last', async () => {
    const shared = browser();
    const first = await saved(await signIn(maya), shared);
    const second = await saved(await signIn(omar), shared);
    expect(second.id).toBe(first.id);

    const own = await saved(await signIn(maya));
    await delivery.deliver(newsFor(maya));
    await until(() => send.mock.calls.length > 0);
    expect(sentTo()).toEqual([own.endpoint]);
  });

  it('follows the settings: phone off, or quiet hours', async () => {
    await saved(await signIn(maya));
    // Off for the phone by default
    await delivery.deliver(newsFor(maya, { kind: 'IDEAS_READY' }));

    const cookie = await signIn(maya);
    const current = await request(app.getHttpServer())
      .get('/notifications/preferences')
      .set('Cookie', cookie)
      .expect(200);
    const hour = new Date().getUTCHours();
    const clock = (value: number) =>
      `${String((value + 24) % 24).padStart(2, '0')}:00`;
    await request(app.getHttpServer())
      .put('/notifications/preferences')
      .set('Cookie', cookie)
      .send({
        ...(current.body as object),
        quietFrom: clock(hour - 1),
        quietUntil: clock(hour + 2),
      })
      .expect(200);
    await delivery.deliver(newsFor(maya));
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses addresses that are not a push service, and other people', async () => {
    const cookie = await signIn(maya);
    await save(cookie, browser('https://localhost/internal')).expect(400);
    await save(cookie, browser('http://fcm.googleapis.com/x')).expect(400);
    await request(app.getHttpServer())
      .post('/push/devices')
      .send(browser())
      .expect(401);

    const { id } = await saved(cookie);
    const remove = (as: string) =>
      request(app.getHttpServer())
        .delete(`/push/devices/${id}`)
        .set('Cookie', as)
        .expect(204);
    await remove(await signIn(omar));
    expect(await exists(id)).toBe(true);
    await remove(cookie);
    expect(await exists(id)).toBe(false);
  });

  it('hides devices from every tenant query, even the owner', async () => {
    await saved(await signIn(maya));
    for (const role of ['MEMBER', 'COACH', 'ORG_ADMIN'] as const) {
      await expect(
        prisma.withTenantContext({ id: maya.id, organizationId, role }, (tx) =>
          tx.pushDevice.findMany(),
        ),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('keeps at most 10 devices for one person', async () => {
    const cookie = await signIn(maya);
    const first = await saved(cookie);
    for (let i = 0; i < 10; i++) await saved(cookie);
    expect(await prisma.pushDevice.count({ where: { userId: maya.id } })).toBe(
      10,
    );
    expect(await exists(first.id)).toBe(false);
  });

  it('is hidden when the server has no keys', async () => {
    publicKey.mockReturnValue(null);
    const cookie = await signIn(maya);
    await request(app.getHttpServer())
      .get('/push/public-key')
      .set('Cookie', cookie)
      .expect(200, { publicKey: null });
    await save(cookie, browser()).expect(404);
  });
});
