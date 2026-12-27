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

  async function assignCoach(organizationId: string, memberId: string) {
    const coach = await prisma.user.create({
      data: {
        name: 'Coach Test',
        email: `e2e-consent-coach-${userIds.length}-${runId}@example.com`,
        role: 'COACH',
        isConfirmed: true,
        organizationId,
      },
    });
    userIds.push(coach.id);
    await prisma.organizationMembership.create({
      data: {
        userId: coach.id,
        organizationId,
        role: 'COACH',
        status: 'ACTIVE',
      },
    });
    await prisma.coachMemberAssignment.create({
      data: { organizationId, coachId: coach.id, memberId },
    });
    return coach;
  }

  it('grant → full habits → revoke → re-grant keeps every row per coach', async () => {
    const { userId, cookie } = await signedInMember('ORGANIZATION');
    const membership = await prisma.organizationMembership.findFirstOrThrow({
      where: { userId },
    });
    const coach = await assignCoach(membership.organizationId, userId);

    await http()
      .get('/profile/sharing-consent')
      .set('Cookie', cookie)
      .expect(200, {
        scope: 'NONE',
        grantedAt: null,
        canShare: true,
        coaches: [
          {
            coachId: coach.id,
            coachName: coach.name,
            scope: 'NONE',
            grantedAt: null,
          },
        ],
      });

    for (const scope of [
      'SUMMARY_ONLY',
      'FULL_HABITS',
      'NONE',
      'SUMMARY_ONLY',
    ]) {
      const res = await http()
        .put('/profile/sharing-consent')
        .set('Cookie', cookie)
        .send({ coachId: coach.id, scope })
        .expect(200);
      expect((res.body as { scope: string }).scope).toBe(scope);
    }

    const rows = await prisma.sharingConsent.findMany({
      where: { userId, coachId: coach.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows).toHaveLength(3);
    expect(rows[0]?.revokedAt).not.toBeNull();
    expect(rows[1]?.revokedAt).not.toBeNull();
    expect(rows[2]?.revokedAt).toBeNull();
  });

  it('rejects sharing with a coach not assigned to the member', async () => {
    const { cookie } = await signedInMember('ORGANIZATION');
    await http()
      .put('/profile/sharing-consent')
      .set('Cookie', cookie)
      .send({
        coachId: '00000000-0000-4000-8000-000000000999',
        scope: 'SUMMARY_ONLY',
      })
      .expect(400);
  });

  it('rejects sharing from a PERSONAL workspace with 400', async () => {
    const { cookie } = await signedInMember('PERSONAL');

    await http()
      .get('/profile/sharing-consent')
      .set('Cookie', cookie)
      .expect(200, {
        scope: 'NONE',
        grantedAt: null,
        canShare: false,
        coaches: [],
      });
    await http()
      .put('/profile/sharing-consent')
      .set('Cookie', cookie)
      .send({
        coachId: '00000000-0000-4000-8000-000000000999',
        scope: 'SUMMARY_ONLY',
      })
      .expect(400);
  });
});
