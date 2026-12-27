import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import type { OrganizationType } from '@repo/db';
import { AppModule } from './../src/app.module';
import { setupApp } from './../src/app.setup';
import { PrismaService } from './../src/database/prisma.service';
import { SessionService } from './../src/auth/session.service';
import { SESSION_COOKIE_NAME } from './../src/auth/session.constants';

// Needs Postgres and Redis: run `npm run services:init` first
describe('Sharing consent (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];

  /** A MEMBER who owns an ACTIVE org of the given type, signed in. */
  async function signedInMember(type: OrganizationType) {
    const key = `${type.toLowerCase()}-${userIds.length}-${runId}`;
    const user = await prisma.user.create({
      data: {
        name: `Consent ${type}`,
        email: `e2e-consent-${key}@example.com`,
        role: 'MEMBER',
        isConfirmed: true,
      },
    });
    userIds.push(user.id);
    const org = await prisma.organization.create({
      data: {
        name: `Consent ${type}`,
        slug: `e2e-consent-${key}`,
        type,
        status: 'ACTIVE',
        createdById: user.id,
      },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { organizationId: org.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId: org.id,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
    const sessionId = await sessions.createSession(user.id);
    return { userId: user.id, cookie: `${SESSION_COOKIE_NAME}=${sessionId}` };
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
  });

  afterAll(async () => {
    await Promise.all(userIds.map((id) => sessions.deleteAllUserSessions(id)));
    // Deleting the creators also deletes their organizations (and everything
    // in them); one statement, so no member is left behind to block it
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('requires a session', () => {
    return http().get('/profile/sharing-consent').expect(401);
  });

  it('grant → revoke → re-grant keeps every row', async () => {
    const { userId, cookie } = await signedInMember('ORGANIZATION');

    await http()
      .get('/profile/sharing-consent')
      .set('Cookie', cookie)
      .expect(200, { scope: 'NONE', grantedAt: null, canShare: true });

    for (const scope of ['SUMMARY_ONLY', 'NONE', 'SUMMARY_ONLY']) {
      const res = await http()
        .put('/profile/sharing-consent')
        .set('Cookie', cookie)
        .send({ scope })
        .expect(200);
      expect((res.body as { scope: string }).scope).toBe(scope);
    }

    const rows = await prisma.sharingConsent.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]?.revokedAt).not.toBeNull();
    expect(rows[1]?.revokedAt).toBeNull();
  });

  it('rejects FULL_HABITS, which is not offered yet', async () => {
    const { cookie } = await signedInMember('ORGANIZATION');
    await http()
      .put('/profile/sharing-consent')
      .set('Cookie', cookie)
      .send({ scope: 'FULL_HABITS' })
      .expect(400);
  });

  it('rejects sharing from a PERSONAL workspace with 400', async () => {
    const { cookie } = await signedInMember('PERSONAL');

    await http()
      .get('/profile/sharing-consent')
      .set('Cookie', cookie)
      .expect(200, { scope: 'NONE', grantedAt: null, canShare: false });
    await http()
      .put('/profile/sharing-consent')
      .set('Cookie', cookie)
      .send({ scope: 'SUMMARY_ONLY' })
      .expect(400);
  });
});
