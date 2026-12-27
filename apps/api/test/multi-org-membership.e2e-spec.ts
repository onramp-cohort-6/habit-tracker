import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  createDefaultLifeAreas,
  type OrganizationType,
  type User,
  type UserRole,
} from '@repo/db';
import {
  membershipLeaveResponseSchema,
  membershipListResponseSchema,
  organizationInviteAcceptResponseSchema,
  profileResponseSchema,
  userResponseSchema,
  weeklyInsightGetResponseSchema,
  weeklyInsightRefreshResponseSchema,
} from '@repo/contracts';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { SESSION_COOKIE_NAME } from '../src/auth/session.constants';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { WEEKLY_INSIGHT_SCHEDULE_QUEUE } from '../src/weekly-insights/weekly-insights.constants';
import { WeeklyInsightsService } from '../src/weekly-insights/weekly-insights.service';
import { WeeklyInsightsScheduler } from '../src/weekly-insights/weekly-insights.scheduler';
import { localDateFor } from '../src/dashboard';
import { toUtcMidnight } from '../src/habits/habit-mapper';

// Multi-organization membership (OHT-44 / J9):
// - Active organization on Session & multi-role enforcement
// - Existing users accepting invites while keeping Personal workspace
// - Leaving an org (immediate revocation, archive, optional personal copy)
// - Per-org UserProfile, AiWeeklyInsight, and AiJob isolation
// - Postgres RLS on OrganizationMembership
// Needs Postgres and Redis: run `npm run services:init` first.
describe('Multi-organization membership (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let aiQueue: Queue;
  let weeklyScheduleQueue: Queue;
  const runId = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const orgIds: string[] = [];
  let userSeq = 0;

  async function createUser(
    name: string,
    role: UserRole = 'MEMBER',
    organizationId: string | null = null,
    onboardingCompleted = true,
  ) {
    const email = `e2e-morg-${userSeq++}-${runId}@example.com`;
    const user = await prisma.user.create({
      data: {
        name,
        email,
        role,
        organizationId,
        isConfirmed: true,
        timezone: 'UTC',
        onboardingCompleted,
      },
    });
    userIds.push(user.id);
    return user;
  }

  async function addMembership(
    userId: string,
    organizationId: string,
    role: UserRole,
  ) {
    return prisma.organizationMembership.create({
      data: { userId, organizationId, role, status: 'ACTIVE' },
    });
  }

  async function createOrgWithOwner(
    label: string,
    type: OrganizationType = 'ORGANIZATION',
    ownerRole: UserRole = 'ORG_ADMIN',
  ) {
    const owner = await createUser(`${label} Owner`, ownerRole);
    const org = await prisma.organization.create({
      data: {
        name: `${label} ${runId}`,
        slug: `e2e-morg-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${runId}-${randomBytes(2).toString('hex')}`,
        type,
        status: 'ACTIVE',
        createdById: owner.id,
        approvedAt: new Date(),
      },
    });
    orgIds.push(org.id);
    await prisma.user.update({
      where: { id: owner.id },
      data: { organizationId: org.id },
    });
    await addMembership(owner.id, org.id, ownerRole);
    await createDefaultLifeAreas(prisma, org.id);
    const updatedOwner: User = { ...owner, organizationId: org.id };
    return { org, owner: updatedOwner };
  }

  async function signIn(userId: string, activeOrganizationId?: string) {
    const sessionId = await sessions.createSession(
      userId,
      activeOrganizationId,
    );
    return `${SESSION_COOKIE_NAME}=${sessionId}`;
  }

  async function waitForWeeklyJob(
    organizationId: string,
    userId: string,
    jobId: string,
  ) {
    for (let i = 0; i < 150; i++) {
      const row = await prisma.aiJob.findFirstOrThrow({
        where: { id: jobId, organizationId, userId },
      });
      if (row.status === 'SUCCEEDED') return row;
      if (row.status === 'FAILED') {
        throw new Error(row.lastError ?? 'Weekly insight job failed');
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Weekly insight job ${jobId} timed out`);
  }

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const fixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_COACH_PROVIDER)
      .useValue(new StubAiCoachProvider())
      .overrideProvider(getQueueToken(AI_COACHING_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(AI_COACHING_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-morg-ai-${runId}`,
          }),
      })
      .overrideProvider(getQueueToken(WEEKLY_INSIGHT_SCHEDULE_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(WEEKLY_INSIGHT_SCHEDULE_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-morg-weekly-${runId}`,
          }),
      })
      .compile();

    app = fixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    aiQueue = app.get(getQueueToken(AI_COACHING_QUEUE));
    weeklyScheduleQueue = app.get(getQueueToken(WEEKLY_INSIGHT_SCHEDULE_QUEUE));
  }, 30_000);

  afterAll(async () => {
    await Promise.all(userIds.map((id) => sessions.deleteAllUserSessions(id)));
    if (userIds.length > 0) {
      await prisma.organizationMembership.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (orgIds.length > 0) {
      await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    }
    await app?.close();
    await aiQueue?.obliterate({ force: true });
    await weeklyScheduleQueue?.obliterate({ force: true });
    await aiQueue?.close();
    await weeklyScheduleQueue?.close();
  });

  describe('multi-role across two organizations', () => {
    it('enforces only the active session organization role and blocks switching to unauthorized orgs', async () => {
      const orgA = await createOrgWithOwner('RoleA', 'PERSONAL', 'MEMBER');
      const orgB = await createOrgWithOwner('RoleB', 'ORGANIZATION');
      const orgC = await createOrgWithOwner('RoleC', 'ORGANIZATION');

      await addMembership(orgA.owner.id, orgB.org.id, 'COACH');
      const cookie = await signIn(orgA.owner.id, orgA.org.id);

      // Active in Org A as MEMBER
      const meA = await http()
        .get('/auth/me')
        .set('Cookie', cookie)
        .expect(200);
      const userA = userResponseSchema.parse(meA.body);
      expect(userA.organizationId).toBe(orgA.org.id);
      expect(userA.role).toBe('MEMBER');
      expect(userA.memberships).toHaveLength(2);

      await http().get('/habits').set('Cookie', cookie).expect(200);
      await http().get('/dashboard/member').set('Cookie', cookie).expect(200);
      await http()
        .get('/dashboard/organization')
        .set('Cookie', cookie)
        .expect(403);
      await http()
        .get('/organizations/invites')
        .set('Cookie', cookie)
        .expect(403);

      // Switch to Org B as COACH
      const switched = await http()
        .post('/memberships/switch')
        .set('Cookie', cookie)
        .send({ organizationId: orgB.org.id })
        .expect(200);
      const userB = userResponseSchema.parse(switched.body);
      expect(userB.organizationId).toBe(orgB.org.id);
      expect(userB.role).toBe('COACH');

      await http().get('/habits').set('Cookie', cookie).expect(403);
      await http().get('/dashboard/member').set('Cookie', cookie).expect(403);
      await http()
        .get('/dashboard/organization')
        .set('Cookie', cookie)
        .expect(200);
      await http()
        .get('/organizations/invites')
        .set('Cookie', cookie)
        .expect(200);

      // Cannot switch to Org C where user has no membership
      await http()
        .post('/memberships/switch')
        .set('Cookie', cookie)
        .send({ organizationId: orgC.org.id })
        .expect(403);

      const listRes = await http()
        .get('/memberships')
        .set('Cookie', cookie)
        .expect(200);
      const list = membershipListResponseSchema.parse(listRes.body);
      expect(list.activeOrganizationId).toBe(orgB.org.id);
      expect(list.memberships).toHaveLength(2);
    });
  });

  describe('existing user accepts invite and keeps personal workspace', () => {
    it('allows inviting an existing user, rejects duplicate active members, and isolates both workspaces', async () => {
      const personal = await createOrgWithOwner(
        'ExistingPersonal',
        'PERSONAL',
        'MEMBER',
      );
      const otherUser = await createUser('OtherUser');
      const orgB = await createOrgWithOwner('InviteTarget', 'ORGANIZATION');

      const personalHealth = await prisma.lifeArea.findFirstOrThrow({
        where: { organizationId: personal.org.id, key: 'health' },
      });
      const personalHabit = await prisma.habit.create({
        data: {
          organizationId: personal.org.id,
          userId: personal.owner.id,
          lifeAreaId: personalHealth.id,
          title: 'Personal Morning Walk',
          frequencyType: 'DAILY',
        },
      });

      const orgBAdminCookie = await signIn(orgB.owner.id, orgB.org.id);
      const memberCookie = await signIn(personal.owner.id, personal.org.id);
      const otherCookie = await signIn(otherUser.id);

      // Inviting an existing account NOT yet in Org B succeeds
      const inviteRes = await http()
        .post('/organizations/invites')
        .set('Cookie', orgBAdminCookie)
        .send({ email: personal.owner.email, targetRole: 'MEMBER' })
        .expect(201);
      const inviteToken = new URL(
        (inviteRes.body as { inviteUrl: string }).inviteUrl,
      ).searchParams.get('invite')!;

      // Another user cannot claim an email-restricted invite
      await http()
        .post('/organizations/invites/accept')
        .set('Cookie', otherCookie)
        .send({ inviteToken })
        .expect(400);

      // Intended existing user accepts the invite and switches into Org B
      const acceptRes = await http()
        .post('/organizations/invites/accept')
        .set('Cookie', memberCookie)
        .send({ inviteToken })
        .expect(200);
      const accepted = organizationInviteAcceptResponseSchema.parse(
        acceptRes.body,
      );
      expect(accepted.membership.organizationId).toBe(orgB.org.id);
      expect(accepted.user.organizationId).toBe(orgB.org.id);
      expect(accepted.user.memberships).toHaveLength(2);

      // Inviting someone who is already ACTIVE in Org B fails with 409
      await http()
        .post('/organizations/invites')
        .set('Cookie', orgBAdminCookie)
        .send({ email: personal.owner.email, targetRole: 'MEMBER' })
        .expect(409);

      // Org B habit list must NOT include Personal habits
      const orgBHabits = await http()
        .get('/habits')
        .set('Cookie', memberCookie)
        .expect(200);
      expect((orgBHabits.body as { habits: unknown[] }).habits).toEqual([]);

      // RLS isolation between Org B and Personal for the same user
      const seenInOrgB = await prisma.withTenantContext(
        { ...personal.owner, organizationId: orgB.org.id, role: 'MEMBER' },
        (tx) => tx.habit.findMany({ select: { id: true } }),
      );
      expect(seenInOrgB).toEqual([]);

      // Switch back to Personal workspace — personal habit is untouched
      await http()
        .post('/memberships/switch')
        .set('Cookie', memberCookie)
        .send({ organizationId: personal.org.id })
        .expect(200);
      const personalHabits = await http()
        .get('/habits')
        .set('Cookie', memberCookie)
        .expect(200);
      expect(
        (personalHabits.body as { habits: { id: string }[] }).habits.map(
          (h) => h.id,
        ),
      ).toEqual([personalHabit.id]);
    });
  });

  describe('leaving an organization (Q3 lifecycle)', () => {
    it('archives org habits, revokes sharing, optionally copies to Personal, and ends access immediately', async () => {
      const personal = await createOrgWithOwner(
        'LeavePersonal',
        'PERSONAL',
        'MEMBER',
      );
      const orgB = await createOrgWithOwner('LeaveOrg', 'ORGANIZATION');
      await addMembership(personal.owner.id, orgB.org.id, 'MEMBER');

      const healthB = await prisma.lifeArea.findFirstOrThrow({
        where: { organizationId: orgB.org.id, key: 'health' },
      });
      const orgHabit = await prisma.habit.create({
        data: {
          organizationId: orgB.org.id,
          userId: personal.owner.id,
          lifeAreaId: healthB.id,
          title: 'Org Strength Routine',
          frequencyType: 'DAILY',
        },
      });
      await prisma.sharingConsent.create({
        data: {
          organizationId: orgB.org.id,
          userId: personal.owner.id,
          scope: 'SUMMARY_ONLY',
          grantedAt: new Date(),
        },
      });

      const memberCookie = await signIn(personal.owner.id, orgB.org.id);

      // Cannot leave personal workspace
      await http()
        .post(`/memberships/${personal.org.id}/leave`)
        .set('Cookie', memberCookie)
        .send({ keepPersonalCopy: false })
        .expect(400);

      // Leave Org B keeping a personal copy
      const leaveRes = await http()
        .post(`/memberships/${orgB.org.id}/leave`)
        .set('Cookie', memberCookie)
        .send({ keepPersonalCopy: true })
        .expect(200);
      const left = membershipLeaveResponseSchema.parse(leaveRes.body);
      expect(left.leftOrganizationId).toBe(orgB.org.id);
      expect(left.archivedHabitsCount).toBe(1);
      expect(left.copiedHabitsCount).toBe(1);
      expect(left.user.organizationId).toBe(personal.org.id);

      // Membership marked LEFT with timestamp; sharing revoked; org habit archived
      const membershipAfter =
        await prisma.organizationMembership.findUniqueOrThrow({
          where: {
            userId_organizationId: {
              userId: personal.owner.id,
              organizationId: orgB.org.id,
            },
          },
        });
      expect(membershipAfter.status).toBe('LEFT');
      expect(membershipAfter.leftAt).not.toBeNull();

      const activeConsents = await prisma.sharingConsent.count({
        where: {
          organizationId: orgB.org.id,
          userId: personal.owner.id,
          revokedAt: null,
        },
      });
      expect(activeConsents).toBe(0);

      const archivedOrgHabit = await prisma.habit.findUniqueOrThrow({
        where: { id: orgHabit.id },
      });
      expect(archivedOrgHabit.isArchived).toBe(true);

      // Copied habit exists as active in Personal workspace
      const personalCopy = await prisma.habit.findFirst({
        where: {
          organizationId: personal.org.id,
          userId: personal.owner.id,
          title: 'Org Strength Routine',
          isArchived: false,
        },
      });
      expect(personalCopy).not.toBeNull();

      // Next request uses Personal workspace immediately; cannot switch back to Org B
      const meAfter = await http()
        .get('/auth/me')
        .set('Cookie', memberCookie)
        .expect(200);
      expect(userResponseSchema.parse(meAfter.body).organizationId).toBe(
        personal.org.id,
      );
      await http()
        .post('/memberships/switch')
        .set('Cookie', memberCookie)
        .send({ organizationId: orgB.org.id })
        .expect(403);

      // Org B dashboard functions exclude the departed member
      const dashboardMembers = await prisma.withTenantContext(
        orgB.owner,
        (tx) =>
          tx.$queryRaw<{ userId: string }[]>`
            SELECT "userId" FROM organization_dashboard_members()`,
      );
      expect(dashboardMembers.some((m) => m.userId === personal.owner.id)).toBe(
        false,
      );
    });
  });

  describe('per-organization Profile, AiWeeklyInsight and AiJob isolation', () => {
    it('isolates profiles, recommendation jobs, and weekly insights for the same user across two orgs', async () => {
      const orgA = await createOrgWithOwner('AiOrgA', 'PERSONAL', 'MEMBER');
      const orgB = await createOrgWithOwner('AiOrgB', 'ORGANIZATION');
      await addMembership(orgA.owner.id, orgB.org.id, 'MEMBER');

      const cookie = await signIn(orgA.owner.id, orgA.org.id);
      const profilePayload = {
        jobTitle: 'Engineer',
        goals: ['Improve sleep'],
        stressLevel: 6,
      };

      // Save identical profile trigger in Org A and Org B
      await http()
        .put('/profile')
        .set('Cookie', cookie)
        .send({ ...profilePayload, bio: 'Bio in A' })
        .expect(200);

      await http()
        .post('/memberships/switch')
        .set('Cookie', cookie)
        .send({ organizationId: orgB.org.id })
        .expect(200);

      const profileBEmpty = await http()
        .get('/profile')
        .set('Cookie', cookie)
        .expect(200);
      expect(profileResponseSchema.parse(profileBEmpty.body).bio).toBeNull();

      await http()
        .put('/profile')
        .set('Cookie', cookie)
        .send({ ...profilePayload, bio: 'Bio in B' })
        .expect(200);

      const recJobs = await prisma.aiJob.findMany({
        where: { userId: orgA.owner.id, jobType: 'RECOMMENDATIONS' },
      });
      expect(recJobs).toHaveLength(2);
      expect(new Set(recJobs.map((j) => j.organizationId))).toEqual(
        new Set([orgA.org.id, orgB.org.id]),
      );

      // Seed distinct habits/check-ins in Org A (health=100%) and Org B (career=100%)
      const today = localDateFor(new Date(), 'UTC');
      const areaA = await prisma.lifeArea.findFirstOrThrow({
        where: { organizationId: orgA.org.id, key: 'health' },
      });
      const habitA = await prisma.habit.create({
        data: {
          organizationId: orgA.org.id,
          userId: orgA.owner.id,
          lifeAreaId: areaA.id,
          title: 'Health Org A',
          frequencyType: 'DAILY',
        },
      });
      await prisma.habitCheckIn.create({
        data: {
          organizationId: orgA.org.id,
          userId: orgA.owner.id,
          habitId: habitA.id,
          checkInDate: toUtcMidnight(today),
          status: 'COMPLETED',
        },
      });

      const areaB = await prisma.lifeArea.findFirstOrThrow({
        where: { organizationId: orgB.org.id, key: 'career' },
      });
      const habitB = await prisma.habit.create({
        data: {
          organizationId: orgB.org.id,
          userId: orgA.owner.id,
          lifeAreaId: areaB.id,
          title: 'Career Org B',
          frequencyType: 'DAILY',
        },
      });
      await prisma.habitCheckIn.create({
        data: {
          organizationId: orgB.org.id,
          userId: orgA.owner.id,
          habitId: habitB.id,
          checkInDate: toUtcMidnight(today),
          status: 'COMPLETED',
        },
      });

      // Generate weekly insight in Org B
      const refreshB = weeklyInsightRefreshResponseSchema.parse(
        (
          await http()
            .post('/ai/weekly-insight/refresh')
            .set('Cookie', cookie)
            .expect(202)
        ).body,
      );
      await waitForWeeklyJob(orgB.org.id, orgA.owner.id, refreshB.job.id);
      const insightB = weeklyInsightGetResponseSchema.parse(
        (
          await http()
            .get('/ai/weekly-insight')
            .set('Cookie', cookie)
            .expect(200)
        ).body,
      );
      expect(
        insightB.insight?.metricsSnapshot.areaCompletionRates.career,
      ).toBeGreaterThan(0);
      expect(insightB.insight?.metricsSnapshot.areaCompletionRates.health).toBe(
        0,
      );

      // Switch to Org A and generate weekly insight for the same ISO week
      await http()
        .post('/memberships/switch')
        .set('Cookie', cookie)
        .send({ organizationId: orgA.org.id })
        .expect(200);
      const refreshA = weeklyInsightRefreshResponseSchema.parse(
        (
          await http()
            .post('/ai/weekly-insight/refresh')
            .set('Cookie', cookie)
            .expect(202)
        ).body,
      );
      await waitForWeeklyJob(orgA.org.id, orgA.owner.id, refreshA.job.id);
      const insightA = weeklyInsightGetResponseSchema.parse(
        (
          await http()
            .get('/ai/weekly-insight')
            .set('Cookie', cookie)
            .expect(200)
        ).body,
      );
      expect(
        insightA.insight?.metricsSnapshot.areaCompletionRates.health,
      ).toBeGreaterThan(0);
      expect(insightA.insight?.metricsSnapshot.areaCompletionRates.career).toBe(
        0,
      );

      // Scheduler enqueues for both active memberships without colliding
      const scheduler = app.get(WeeklyInsightsScheduler);
      const enqueueSpy = jest
        .spyOn(app.get(WeeklyInsightsService), 'enqueue')
        .mockResolvedValue({} as never);
      try {
        await scheduler.enqueueMembers(new Date());
        const orgsQueued = enqueueSpy.mock.calls
          .filter(([, userId]) => userId === orgA.owner.id)
          .map(([orgId]) => orgId);
        expect(orgsQueued).toContain(orgA.org.id);
        expect(orgsQueued).toContain(orgB.org.id);
      } finally {
        enqueueSpy.mockRestore();
      }
    });
  });

  describe('Postgres RLS on OrganizationMembership', () => {
    it('isolates memberships to the active tenant context', async () => {
      const orgA = await createOrgWithOwner('RlsA', 'ORGANIZATION');
      const orgB = await createOrgWithOwner('RlsB', 'ORGANIZATION');

      const seenByA = await prisma.withTenantContext(orgA.owner, (tx) =>
        tx.organizationMembership.findMany({
          select: { organizationId: true, userId: true },
        }),
      );
      expect(seenByA).toEqual([
        { organizationId: orgA.org.id, userId: orgA.owner.id },
      ]);

      const mutated = await prisma.withTenantContext(orgA.owner, (tx) =>
        tx.organizationMembership.updateMany({
          where: { organizationId: orgB.org.id },
          data: { status: 'LEFT' },
        }),
      );
      expect(mutated.count).toBe(0);
    });
  });
});
