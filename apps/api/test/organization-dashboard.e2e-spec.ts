import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import { createDefaultLifeAreas, type UserRole } from '@repo/db';
import type { OrganizationDashboardResponse } from '@repo/contracts';
import { AppModule } from './../src/app.module';
import { setupApp } from './../src/app.setup';
import { PrismaService } from './../src/database/prisma.service';
import { SessionService } from './../src/auth/session.service';
import { SESSION_COOKIE_NAME } from './../src/auth/session.constants';
import { localDateFor } from './../src/dashboard';

// Needs Postgres and Redis: run `npm run services:init` first
describe('Organization dashboard (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];
  let userCount = 0;

  /** An ACTIVE ORGANIZATION org owned by a signed-in ORG_ADMIN. */
  async function organization(label: string) {
    const admin = await prisma.user.create({
      data: {
        name: `${label} Admin`,
        email: `e2e-orgdash-${label}-admin-${runId}@example.com`,
        role: 'ORG_ADMIN',
        isConfirmed: true,
      },
    });
    userIds.push(admin.id);
    const org = await prisma.organization.create({
      data: {
        name: `${label} ${runId}`,
        slug: `e2e-orgdash-${label}-${runId}`,
        type: 'ORGANIZATION',
        status: 'ACTIVE',
        createdById: admin.id,
      },
    });
    await prisma.user.update({
      where: { id: admin.id },
      data: { organizationId: org.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: admin.id,
        organizationId: org.id,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
      },
    });
    await createDefaultLifeAreas(prisma, org.id);
    return { id: org.id, admin: await signIn(admin.id) };
  }

  async function user(organizationId: string, role: UserRole, name: string) {
    const created = await prisma.user.create({
      data: {
        name,
        email: `e2e-orgdash-${userCount++}-${runId}@example.com`,
        role,
        isConfirmed: true,
        organizationId,
      },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: created.id,
        organizationId,
        role,
        status: 'ACTIVE',
      },
    });
    userIds.push(created.id);
    return created;
  }

  /** A MEMBER with one DAILY habit, checked in today. */
  async function activeMember(organizationId: string, name: string) {
    const member = await user(organizationId, 'MEMBER', name);
    const area = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId, userId: null, key: 'health' },
    });
    const habit = await prisma.habit.create({
      data: {
        organizationId,
        userId: member.id,
        lifeAreaId: area.id,
        title: `${name} secret habit`,
        frequencyType: 'DAILY',
      },
    });
    await prisma.habitCheckIn.create({
      data: {
        organizationId,
        userId: member.id,
        habitId: habit.id,
        checkInDate: new Date(`${localDateFor(new Date(), 'UTC')}T00:00:00Z`),
        status: 'COMPLETED',
        note: `${name} private note`,
      },
    });
    return member;
  }

  async function signIn(userId: string) {
    const sessionId = await sessions.createSession(userId);
    return `${SESSION_COOKIE_NAME}=${sessionId}`;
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
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const dashboard = (cookie: string) =>
    http().get('/dashboard/organization').set('Cookie', cookie);

  it('requires a session', () => {
    return http().get('/dashboard/organization').expect(401);
  });

  it('is forbidden to members', async () => {
    const org = await organization('member-check');
    const member = await activeMember(org.id, 'Curious Member');

    await dashboard(await signIn(member.id)).expect(403);
  });

  it('suppresses breakdowns at k = 4, shows them at k = 5, and only for its own org', async () => {
    const orgA = await organization('a');
    const orgB = await organization('b');
    const coachA = await user(orgA.id, 'COACH', 'Coach A');
    const coachCookie = await signIn(coachA.id);

    for (let i = 1; i <= 4; i++) {
      const m = await activeMember(orgA.id, `Alpha ${i}`);
      await prisma.coachMemberAssignment.create({
        data: { organizationId: orgA.id, coachId: coachA.id, memberId: m.id },
      });
    }
    // Org B is busy and has an opted-in member: none of it may leak into A
    for (let i = 1; i <= 6; i++) await activeMember(orgB.id, `Bravo ${i}`);
    const bravoSharer = await activeMember(orgB.id, 'Bravo Sharer');
    await prisma.sharingConsent.create({
      data: {
        organizationId: orgB.id,
        userId: bravoSharer.id,
        scope: 'SUMMARY_ONLY',
        grantedAt: new Date(),
      },
    });

    const k4 = (await dashboard(coachCookie).expect(200))
      .body as OrganizationDashboardResponse;
    expect(k4).toMatchObject({
      totalMembers: 4,
      activeMembers: 4,
      suppressed: true,
      lifeAreas: null,
      scoreDistribution: null,
      trend: null,
      sharedWithYou: [],
    });

    const alpha5 = await activeMember(orgA.id, 'Alpha 5');
    await prisma.coachMemberAssignment.create({
      data: {
        organizationId: orgA.id,
        coachId: coachA.id,
        memberId: alpha5.id,
      },
    });
    const k5Response = await dashboard(coachCookie).expect(200);
    const k5 = k5Response.body as OrganizationDashboardResponse;
    expect(k5).toMatchObject({
      totalMembers: 5,
      activeMembers: 5,
      participationRate: 100,
      suppressed: false,
    });
    expect(k5.lifeAreas).toHaveLength(4);
    expect(k5.trend).toHaveLength(30);
    expect(k5.scoreDistribution?.reduce((n, b) => n + b.memberCount, 0)).toBe(
      5,
    );

    // No names, habit titles or notes from either org
    const raw = JSON.stringify(k5Response.body);
    for (const leak of ['Alpha', 'Bravo', 'secret habit', 'private note']) {
      expect(raw).not.toContain(leak);
    }

    // The org admin sees the same anonymised view
    const adminView = (await dashboard(orgA.admin).expect(200))
      .body as OrganizationDashboardResponse;
    expect(adminView.activeMembers).toBe(5);
  });

  it('names only members who opted in for their assigned coach, and keeps admins anonymous', async () => {
    const org = await organization('consent');
    const coach = await user(org.id, 'COACH', 'Consent Coach');
    const sharer = await activeMember(org.id, 'Open Olivia');
    const hidden = await activeMember(org.id, 'Private Pat');
    await prisma.coachMemberAssignment.createMany({
      data: [
        { organizationId: org.id, coachId: coach.id, memberId: sharer.id },
        { organizationId: org.id, coachId: coach.id, memberId: hidden.id },
      ],
    });
    await prisma.sharingConsent.create({
      data: {
        organizationId: org.id,
        userId: sharer.id,
        coachId: coach.id,
        scope: 'SUMMARY_ONLY',
        grantedAt: new Date(),
      },
    });

    const response = await dashboard(await signIn(coach.id)).expect(200);
    const body = response.body as OrganizationDashboardResponse;

    expect(body.suppressed).toBe(true);
    expect(body.sharedWithYou).toEqual([
      expect.objectContaining({ userId: sharer.id, name: 'Open Olivia' }),
    ]);
    expect(JSON.stringify(response.body)).not.toContain('Private Pat');

    const adminBody = (await dashboard(org.admin).expect(200))
      .body as OrganizationDashboardResponse;
    expect(adminBody.sharedWithYou).toEqual([]);
  });
});
