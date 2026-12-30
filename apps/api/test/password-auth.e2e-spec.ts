import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import type { UserResponse } from '@repo/contracts';
import { AppModule } from './../src/app.module';
import { setupApp } from './../src/app.setup';
import { PrismaService } from './../src/database/prisma.service';
import { hashToken } from './../src/common';
import { MAIL_QUEUE } from './../src/mail/mail.constants';

const PASSWORD = 'seven quiet rivers at dawn';
const OTHER_PASSWORD = 'eleven loud kettles by noon';

// Needs Postgres and Redis: run `npm run services:init` first
describe('Password sign-in (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let redis: Redis;
  let queueAdd: jest.SpyInstance;
  const runId = randomBytes(4).toString('hex');
  const email = (label: string) => `pw-${label}-${runId}@example.com`;

  const post = (path: string, body: object, cookie?: string) => {
    const call = request(app.getHttpServer()).post(path);
    return (cookie ? call.set('Cookie', cookie) : call).send(body);
  };
  const login = (address: string, password: string) =>
    post('/auth/login', { email: address, password });
  const cookieOf = (response: request.Response) =>
    (response.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
  const me = (cookie: string) =>
    request(app.getHttpServer()).get('/auth/me').set('Cookie', cookie);

  /** The token in the newest link emailed to an address. */
  const emailedToken = (address: string): string => {
    const calls = queueAdd.mock.calls as [
      string,
      { email: string; url?: string; magicLink?: string },
    ][];
    const mail = calls.filter(([, data]) => data.email === address).at(-1)![1];
    return new URL((mail.url ?? mail.magicLink)!).searchParams.get('token')!;
  };
  const emailCount = (address: string) =>
    (queueAdd.mock.calls as [string, { email: string }][]).filter(
      ([, data]) => data.email === address,
    ).length;

  /** Registers and confirms an account, and returns its session cookie. */
  const registerConfirmed = async (label: string): Promise<string> => {
    await post('/auth/register', {
      name: 'Pat',
      email: email(label),
      password: PASSWORD,
    }).expect(201);
    const confirmed = await post('/auth/email/confirm', {
      token: emailedToken(email(label)),
    }).expect(200);
    return cookieOf(confirmed);
  };

  const clearLimits = async () => {
    const keys = await redis.keys('auth-limit:*');
    if (keys.length > 0) await redis.del(...keys);
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>('REDIS_CLIENT');
    // The tokens are only in the emails, so read them from the queue
    queueAdd = jest.spyOn(app.get<Queue>(getQueueToken(MAIL_QUEUE)), 'add');
  });

  beforeEach(clearLimits);

  afterAll(async () => {
    await clearLimits();
    await prisma.user.deleteMany({
      where: { email: { startsWith: 'pw-', contains: runId } },
    });
    await app.close();
  });

  it('registers, refuses sign-in before confirming, then confirms and signs in', async () => {
    const address = email('new');
    await post('/auth/register', {
      name: 'Pat',
      email: address,
      password: PASSWORD,
    }).expect(201, { success: true });

    const stored = await prisma.user.findUniqueOrThrow({
      where: { email: address },
      include: { passwordCredential: true, authTokens: true },
    });
    const token = emailedToken(address);
    expect(stored.passwordCredential!.hash).toMatch(/^\$argon2id\$/);
    expect(stored.authTokens.map((t) => t.tokenHash)).toEqual([
      hashToken(token),
    ]);

    await login(address, PASSWORD).expect(403);
    await login(address, OTHER_PASSWORD).expect(401);

    const confirmed = await post('/auth/email/confirm', { token }).expect(200);
    await me(cookieOf(confirmed)).expect(200);
    // The link works once
    await post('/auth/email/confirm', { token }).expect(404);

    const signedIn = await login(address, PASSWORD).expect(200);
    const { user } = signedIn.body as { user: UserResponse };
    expect(user).toMatchObject({ email: address, isConfirmed: true });
    expect(JSON.stringify(signedIn.body)).not.toContain('argon2');
  });

  it('a new confirm link cancels the old one, and an expired link is refused', async () => {
    const address = email('resend');
    await post('/auth/register', {
      name: 'Pat',
      email: address,
      password: PASSWORD,
    }).expect(201);
    const first = emailedToken(address);

    await post('/auth/email/resend', { email: address }).expect(200);
    const second = emailedToken(address);
    await post('/auth/email/confirm', { token: first }).expect(404);

    await prisma.authToken.update({
      where: { tokenHash: hashToken(second) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await post('/auth/email/confirm', { token: second }).expect(404);
  });

  it('only one of two requests with the same link succeeds', async () => {
    const address = email('race');
    await post('/auth/register', {
      name: 'Pat',
      email: address,
      password: PASSWORD,
    }).expect(201);
    const token = emailedToken(address);

    const answers = await Promise.all([
      post('/auth/email/confirm', { token }),
      post('/auth/email/confirm', { token }),
    ]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 404]);
  });

  it('refuses a short or common password and creates no account', async () => {
    for (const password of ['too short', 'qwerty123456789']) {
      await post('/auth/register', {
        name: 'Pat',
        email: email('weak'),
        password,
      }).expect(400);
    }
    expect(await prisma.user.count({ where: { email: email('weak') } })).toBe(
      0,
    );
  });

  it('an invited member with a password lands in the inviting company', async () => {
    const owner = await prisma.user.create({
      data: { name: 'Owner', email: email('owner'), role: 'ORG_ADMIN' },
    });
    const org = await prisma.organization.create({
      data: {
        name: 'Password Org',
        slug: `pw-org-${runId}`,
        status: 'ACTIVE',
        createdById: owner.id,
      },
    });
    const inviteToken = randomBytes(32).toString('hex');
    await prisma.organizationInvite.create({
      data: {
        organizationId: org.id,
        tokenHash: hashToken(inviteToken),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await post('/auth/register', {
      name: 'Invited',
      email: email('invited'),
      password: PASSWORD,
      inviteToken,
    }).expect(201);
    const confirmed = await post('/auth/email/confirm', {
      token: emailedToken(email('invited')),
    }).expect(200);
    expect((confirmed.body as { user: UserResponse }).user).toMatchObject({
      organizationId: org.id,
      role: 'MEMBER',
    });
  });

  it('registers an organization with a password', async () => {
    await post('/auth/register-organization', {
      name: 'Olivia',
      email: email('orgadmin'),
      organizationName: 'Password Health',
      password: PASSWORD,
    }).expect(201);
    await post('/auth/email/confirm', {
      token: emailedToken(email('orgadmin')),
    }).expect(200);

    const signedIn = await login(email('orgadmin'), PASSWORD).expect(200);
    expect((signedIn.body as { user: UserResponse }).user.role).toBe(
      'ORG_ADMIN',
    );
  });

  it('forgot password answers the same for unknown emails and emails nobody', async () => {
    await registerConfirmed('known');

    const known = await post('/auth/password/forgot', {
      email: email('known'),
    }).expect(200);
    const unknown = await post('/auth/password/forgot', {
      email: email('nobody'),
    }).expect(200);
    expect(unknown.body).toEqual(known.body);
    expect(emailCount(email('nobody'))).toBe(0);
  });

  it('a magic-link member makes a password, and every old session ends', async () => {
    const address = email('magic');
    await post('/auth/register', { name: 'Maya', email: address }).expect(201);
    const signedIn = await post('/auth/magic-link/verify', {
      token: emailedToken(address),
    }).expect(200);
    const oldCookie = cookieOf(signedIn);
    // A sign-in link that is still open when the password is made
    await post('/auth/magic-link', { email: address }).expect(200);
    const openMagicLink = emailedToken(address);

    await post('/auth/password/forgot', { email: address }).expect(200);
    const token = emailedToken(address);
    // A refused password does not use the link up
    await post('/auth/password/reset', {
      token,
      password: 'qwerty123456789',
    }).expect(400);
    await post('/auth/password/reset', { token, password: PASSWORD }).expect(
      200,
    );
    await post('/auth/password/reset', {
      token,
      password: OTHER_PASSWORD,
    }).expect(404);

    await me(oldCookie).expect(401);
    await post('/auth/magic-link/verify', { token: openMagicLink }).expect(404);
    await login(address, PASSWORD).expect(200);

    // The magic link still works next to the password
    await post('/auth/magic-link', { email: address }).expect(200);
    await post('/auth/magic-link/verify', {
      token: emailedToken(address),
    }).expect(200);
    await login(address, PASSWORD).expect(200);
  });

  it('a confirm link cannot be used to reset a password', async () => {
    const address = email('purpose');
    await post('/auth/register', {
      name: 'Pat',
      email: address,
      password: PASSWORD,
    }).expect(201);
    await post('/auth/password/reset', {
      token: emailedToken(address),
      password: OTHER_PASSWORD,
    }).expect(404);
  });

  it('drops a password set by someone who never proved they own the address', async () => {
    const address = email('squatted');
    await post('/auth/register', {
      name: 'Stranger',
      email: address,
      password: PASSWORD,
    }).expect(201);

    // The real owner signs in with a magic link
    await post('/auth/magic-link', { email: address }).expect(200);
    await post('/auth/magic-link/verify', {
      token: emailedToken(address),
    }).expect(200);

    await login(address, PASSWORD).expect(401);
  });

  it('changing the password needs the current one and signs out other devices', async () => {
    const thisDevice = await registerConfirmed('change');
    const otherDevice = cookieOf(
      await login(email('change'), PASSWORD).expect(200),
    );
    const change = (currentPassword: string) =>
      post(
        '/auth/password/change',
        { currentPassword, newPassword: OTHER_PASSWORD },
        thisDevice,
      );

    await change('not my password').expect(400);
    await me(otherDevice).expect(200);
    await change(PASSWORD).expect(200);

    await me(thisDevice).expect(200);
    await me(otherDevice).expect(401);
    await login(email('change'), PASSWORD).expect(401);
    await login(email('change'), OTHER_PASSWORD).expect(200);
    await post('/auth/password/change', {
      currentPassword: PASSWORD,
      newPassword: OTHER_PASSWORD,
    }).expect(401);
  });

  it('blocks an email after 5 wrong tries, even when they arrive together', async () => {
    await registerConfirmed('limit');
    const answers = await Promise.all(
      Array.from({ length: 7 }, () => login(email('limit'), OTHER_PASSWORD)),
    );
    const statuses = answers.map((a) => a.status).sort();
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429]);
    // The right password has to wait too
    await login(email('limit'), PASSWORD).expect(429);
  });

  it('blocks one network after 20 wrong tries on different emails', async () => {
    for (let i = 0; i < 20; i += 1) {
      await login(email(`guess-${i}`), OTHER_PASSWORD).expect(401);
    }
    await login(email('guess-20'), OTHER_PASSWORD).expect(429);
  });

  it('sends at most 3 emails an hour to one address, known or not', async () => {
    const address = `pw-limit-${runId}@limits.test`;
    for (let i = 0; i < 3; i += 1) {
      await post('/auth/password/forgot', { email: address }).expect(200);
    }
    await post('/auth/password/forgot', { email: address }).expect(429);
    await post('/auth/magic-link', { email: address }).expect(429);
    await post('/auth/email/resend', { email: address }).expect(429);
  });

  it('saves the sidebar color without touching the time zone', async () => {
    const cookie = await registerConfirmed('color');
    const patch = (body: object) =>
      request(app.getHttpServer())
        .patch('/auth/me')
        .set('Cookie', cookie)
        .send(body);

    await patch({ timezone: 'Asia/Beirut' }).expect(200);
    const updated = await patch({ sidebarColor: 'PURPLE' }).expect(200);
    expect(updated.body).toMatchObject({
      sidebarColor: 'PURPLE',
      timezone: 'Asia/Beirut',
    });
    await patch({ sidebarColor: 'PINK' }).expect(400);
    await patch({}).expect(400);
  });

  it('the tenant database role cannot read passwords or links', async () => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: 'member@techcorp.example.com' },
    });
    await expect(
      prisma.withTenantContext(user, (tx) => tx.passwordCredential.count()),
    ).rejects.toThrow();
    await expect(
      prisma.withTenantContext(user, (tx) => tx.authToken.count()),
    ).rejects.toThrow();
  });
});
