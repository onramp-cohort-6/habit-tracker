import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomBytes, randomUUID } from 'node:crypto';
import { createDefaultLifeAreas, type User, type UserRole } from '@repo/db';
import {
  coachAssignmentListResponseSchema,
  goalListResponseSchema,
  goalMutationResponseSchema,
  organizationDashboardResponseSchema,
  programInsightGenerateResponseSchema,
  programInsightListResponseSchema,
  sharingConsentResponseSchema,
} from '@repo/contracts';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { SESSION_COOKIE_NAME } from '../src/auth/session.constants';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { PROGRAM_INSIGHT_SCHEDULE_QUEUE } from '../src/program-insights/program-insights.constants';
import { localDateFor } from '../src/dashboard';
import { toUtcMidnight } from '../src/habits/habit-mapper';

// Cross-coach isolation, rosters, goals linked to habits, and per-coach sharing (OHT-48 / J10).
// Needs Postgres and Redis: run `npm run services:init` first.
describe('Coach rosters, goals & per-coach sharing (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let aiQueue: Queue;
  let programScheduleQueue: Queue;
  const runId = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const orgIds: string[] = [];
  let seq = 0;
  const today = localDateFor(new Date(), 'UTC');

  async function createUser(
    name: string,
    role: UserRole = 'MEMBER',
    organizationId: string | null = null,
  ) {
    const user = await prisma.user.create({
      data: {
        name,
        email: `e2e-j10-${seq++}-${runId}@example.com`,
        role,
        organizationId,
        isConfirmed: true,
        timezone: 'UTC',
        onboardingCompleted: true,
      },
    });
    userIds.push(user.id);
    if (organizationId) {
      await prisma.organizationMembership.create({
        data: { userId: user.id, organizationId, role, status: 'ACTIVE' },
      });
    }
    return user;
  }

  async function createOrg(label: string) {
    const admin = await createUser(`${label} Admin`, 'ORG_ADMIN');
    const org = await prisma.organization.create({
      data: {
        name: `${label} ${runId}`,
        slug: `e2e-j10-${label.toLowerCase()}-${runId}-${randomBytes(2).toString('hex')}`,
        type: 'ORGANIZATION',
        status: 'ACTIVE',
        createdById: admin.id,
        approvedAt: new Date(),
      },
    });
    orgIds.push(org.id);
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
    const health = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId: org.id, userId: null, key: 'health' },
    });
    return {
      org,
      admin: { ...admin, organizationId: org.id } as User,
      healthAreaId: health.id,
    };
  }

  async function signIn(userId: string, organizationId: string) {
    const sid = await sessions.createSession(userId, organizationId);
    return `${SESSION_COOKIE_NAME}=${sid}`;
  }

  async function waitForProgramInsight(
    organizationId: string,
    coachId: string | null,
  ) {
    for (let i = 0; i < 150; i++) {
      const row = await prisma.aiProgramInsight.findFirst({
        where: { organizationId, coachId },
      });
      if (row) return row;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Program insight timed out for coachId=${coachId}`);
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
            prefix: `e2e-j10-ai-${runId}`,
          }),
      })
      .overrideProvider(getQueueToken(PROGRAM_INSIGHT_SCHEDULE_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(PROGRAM_INSIGHT_SCHEDULE_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-j10-sched-${runId}`,
          }),
      })
      .compile();

    app = fixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    aiQueue = app.get(getQueueToken(AI_COACHING_QUEUE));
    programScheduleQueue = app.get(
      getQueueToken(PROGRAM_INSIGHT_SCHEDULE_QUEUE),
    );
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
    await programScheduleQueue?.obliterate({ force: true });
    await aiQueue?.close();
    await programScheduleQueue?.close();
  });

  it('isolates two coaches in one organization across dashboards, Program Insights, and k>=5 while admins see org-wide anonymous aggregates', async () => {
    const { org, admin, healthAreaId } = await createOrg('Roster');
    const coach1 = await createUser('Coach One', 'COACH', org.id);
    const coach2 = await createUser('Coach Two', 'COACH', org.id);
    const adminCookie = await signIn(admin.id, org.id);
    const coach1Cookie = await signIn(coach1.id, org.id);
    const coach2Cookie = await signIn(coach2.id, org.id);

    const makeActiveMember = async (label: string, coachId: string) => {
      const m = await createUser(label, 'MEMBER', org.id);
      const habit = await prisma.habit.create({
        data: {
          organizationId: org.id,
          userId: m.id,
          lifeAreaId: healthAreaId,
          title: `${label} habit`,
          frequencyType: 'DAILY',
        },
      });
      await prisma.habitCheckIn.create({
        data: {
          organizationId: org.id,
          userId: m.id,
          habitId: habit.id,
          checkInDate: toUtcMidnight(today),
          status: 'COMPLETED',
        },
      });
      await http()
        .post('/coach-assignments')
        .set('Cookie', adminCookie)
        .send({ coachId, memberId: m.id })
        .expect(201);
      return m;
    };

    // Coach 1 has 5 members (meets k>=5); Coach 2 has 2 members (suppressed)
    for (let i = 1; i <= 5; i++) {
      await makeActiveMember(`Roster1-${i}`, coach1.id);
    }
    for (let i = 1; i <= 2; i++) {
      await makeActiveMember(`Roster2-${i}`, coach2.id);
    }

    const dash1 = organizationDashboardResponseSchema.parse(
      (
        await http()
          .get('/dashboard/organization')
          .set('Cookie', coach1Cookie)
          .expect(200)
      ).body,
    );
    expect(dash1.totalMembers).toBe(5);
    expect(dash1.activeMembers).toBe(5);
    expect(dash1.suppressed).toBe(false);

    const dash2 = organizationDashboardResponseSchema.parse(
      (
        await http()
          .get('/dashboard/organization')
          .set('Cookie', coach2Cookie)
          .expect(200)
      ).body,
    );
    expect(dash2.totalMembers).toBe(2);
    expect(dash2.activeMembers).toBe(2);
    expect(dash2.suppressed).toBe(true);

    // Admin sees all 7 members anonymously (sharedWithYou stays empty)
    const dashAdmin = organizationDashboardResponseSchema.parse(
      (
        await http()
          .get('/dashboard/organization')
          .set('Cookie', adminCookie)
          .expect(200)
      ).body,
    );
    expect(dashAdmin.totalMembers).toBe(7);
    expect(dashAdmin.suppressed).toBe(false);
    expect(dashAdmin.sharedWithYou).toEqual([]);

    // Program Insights scoped per coach (Coach 2 cannot generate with k=2 or see Coach 1's)
    const gen1 = programInsightGenerateResponseSchema.parse(
      (
        await http()
          .post('/ai/program-insights/generate')
          .set('Cookie', coach1Cookie)
          .expect(202)
      ).body,
    );
    expect(gen1.job.jobType).toBe('PROGRAM_INSIGHT');
    const insight1 = await waitForProgramInsight(org.id, coach1.id);
    expect(insight1.activeMemberCount).toBe(5);

    await http()
      .post('/ai/program-insights/generate')
      .set('Cookie', coach2Cookie)
      .expect(422);

    const list2 = programInsightListResponseSchema.parse(
      (
        await http()
          .get('/ai/program-insights')
          .set('Cookie', coach2Cookie)
          .expect(200)
      ).body,
    );
    expect(list2.insights).toEqual([]);

    // RLS: Coach 2 cannot read Coach 1's insight row even without a coachId filter
    const rlsInsight2 = await prisma.withTenantContext(coach2, (tx) =>
      tx.aiProgramInsight.findMany({ select: { id: true } }),
    );
    expect(rlsInsight2).toEqual([]);
  });

  it('auto-assigns invited members to the inviting coach and enforces coach-goal, habit, and per-coach sharing boundaries', async () => {
    const { org, admin, healthAreaId } = await createOrg('Goals');
    const coach1 = await createUser('Coach Alpha', 'COACH', org.id);
    const coach2 = await createUser('Coach Beta', 'COACH', org.id);
    const member = await createUser('Mila Member', 'MEMBER', null);
    const adminCookie = await signIn(admin.id, org.id);
    const coach1Cookie = await signIn(coach1.id, org.id);
    const coach2Cookie = await signIn(coach2.id, org.id);

    // Give member a personal workspace first
    const personalOrg = await prisma.organization.create({
      data: {
        name: 'Mila Personal',
        slug: `e2e-j10-mila-${runId}`,
        type: 'PERSONAL',
        status: 'ACTIVE',
        createdById: member.id,
        approvedAt: new Date(),
      },
    });
    orgIds.push(personalOrg.id);
    await prisma.user.update({
      where: { id: member.id },
      data: { organizationId: personalOrg.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: member.id,
        organizationId: personalOrg.id,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
    const memberCookie = await signIn(member.id, personalOrg.id);

    // Coach 1 invites member -> records coachId -> auto-assigns on accept
    const inviteRes = await http()
      .post('/organizations/invites')
      .set('Cookie', coach1Cookie)
      .send({ email: member.email, targetRole: 'MEMBER' })
      .expect(201);
    const inviteToken = new URL(
      (inviteRes.body as { inviteUrl: string }).inviteUrl,
    ).searchParams.get('invite')!;
    expect(
      (inviteRes.body as { invite: { coachId: string } }).invite.coachId,
    ).toBe(coach1.id);

    await http()
      .post('/organizations/invites/accept')
      .set('Cookie', memberCookie)
      .send({ inviteToken })
      .expect(200);

    // Member is assigned to Coach 1 (and NOT Coach 2)
    const assignments1 = coachAssignmentListResponseSchema.parse(
      (
        await http()
          .get('/coach-assignments')
          .set('Cookie', coach1Cookie)
          .expect(200)
      ).body,
    );
    expect(assignments1.assignments.map((a) => a.memberId)).toEqual([
      member.id,
    ]);

    // Coach 1 creates a goal + linked habit for Mila
    const createdGoal = goalMutationResponseSchema.parse(
      (
        await http()
          .post(`/coach/members/${member.id}/goals`)
          .set('Cookie', coach1Cookie)
          .send({
            title: 'Build sleep consistency',
            description: 'In bed by 11pm',
            habits: [
              {
                lifeAreaId: healthAreaId,
                title: 'Screens off at 22:30',
                frequencyType: 'DAILY',
              },
            ],
          })
          .expect(201)
      ).body,
    );
    expect(createdGoal.goal.coachId).toBe(coach1.id);
    expect(createdGoal.goal.habits).toHaveLength(1);
    const assignedHabitId = createdGoal.goal.habits[0]!.id;

    // Coach 2 CANNOT view or create goals for Mila (not on Coach 2's roster)
    await http()
      .get(`/coach/members/${member.id}/goals`)
      .set('Cookie', coach2Cookie)
      .expect(403);
    await http()
      .post(`/coach/members/${member.id}/goals`)
      .set('Cookie', coach2Cookie)
      .send({ title: 'Intruder goal' })
      .expect(403);

    // Member creates a personal goal -> keeps goals & queues AI refresh
    const personalGoal = goalMutationResponseSchema.parse(
      (
        await http()
          .post('/goals')
          .set('Cookie', memberCookie)
          .send({ title: 'Read 12 books' })
          .expect(201)
      ).body,
    );
    expect(personalGoal.goal.coachId).toBeNull();
    expect(personalGoal.refreshQueued).toBe(true);

    // Member cannot edit Coach 1's assigned goal
    await http()
      .put(`/goals/${createdGoal.goal.id}`)
      .set('Cookie', memberCookie)
      .send({ title: 'Tampered' })
      .expect(403);

    // Member creates a personal habit in org
    const personalHabit = await prisma.habit.create({
      data: {
        organizationId: org.id,
        userId: member.id,
        lifeAreaId: healthAreaId,
        goalId: personalGoal.goal.id,
        title: 'Private journaling',
        frequencyType: 'DAILY',
      },
    });

    // Member assigns Coach 2 as well, grants FULL_HABITS to Coach 1 and NONE to Coach 2
    await http()
      .post('/coach-assignments')
      .set('Cookie', adminCookie)
      .send({ coachId: coach2.id, memberId: member.id })
      .expect(201);

    const shareRes = sharingConsentResponseSchema.parse(
      (
        await http()
          .put('/profile/sharing-consent')
          .set('Cookie', memberCookie)
          .send({ coachId: coach1.id, scope: 'FULL_HABITS' })
          .expect(200)
      ).body,
    );
    expect(shareRes.coaches).toHaveLength(2);
    expect(shareRes.coaches.find((c) => c.coachId === coach1.id)?.scope).toBe(
      'FULL_HABITS',
    );
    expect(shareRes.coaches.find((c) => c.coachId === coach2.id)?.scope).toBe(
      'NONE',
    );

    // RLS: Coach 1 sees assigned habit + personal habit; Coach 2 sees NEITHER
    const coach1SeesHabits = await prisma.withTenantContext(coach1, (tx) =>
      tx.habit.findMany({ select: { id: true } }),
    );
    expect(coach1SeesHabits.map((h) => h.id).sort()).toEqual(
      [assignedHabitId, personalHabit.id].sort(),
    );
    const coach2SeesHabits = await prisma.withTenantContext(coach2, (tx) =>
      tx.habit.findMany({ select: { id: true } }),
    );
    expect(coach2SeesHabits).toEqual([]);

    // Withdrawing FULL_HABITS from Coach 1 takes effect immediately on the next request
    await http()
      .put('/profile/sharing-consent')
      .set('Cookie', memberCookie)
      .send({ coachId: coach1.id, scope: 'NONE' })
      .expect(200);
    const coach1AfterRevoke = await prisma.withTenantContext(coach1, (tx) =>
      tx.habit.findMany({ select: { id: true } }),
    );
    expect(coach1AfterRevoke.map((h) => h.id)).toEqual([assignedHabitId]);

    // Unassigning member from Coach 1 immediately archives Coach 1's goal & habit and removes access
    await http()
      .delete(`/coach-assignments/${coach1.id}/${member.id}`)
      .set('Cookie', adminCookie)
      .expect(200);

    const coach1AfterUnassign = await prisma.withTenantContext(coach1, (tx) =>
      tx.habit.findMany({ select: { id: true } }),
    );
    expect(coach1AfterUnassign).toEqual([]);

    const memberGoals = goalListResponseSchema.parse(
      (
        await http()
          .get('/goals?archived=false')
          .set('Cookie', memberCookie)
          .expect(200)
      ).body,
    );
    expect(memberGoals.goals.map((g) => g.id)).toEqual([personalGoal.goal.id]);

    const archivedGoal = await prisma.goal.findUniqueOrThrow({
      where: { id: createdGoal.goal.id },
    });
    expect(archivedGoal.isArchived).toBe(true);
    const archivedHabit = await prisma.habit.findUniqueOrThrow({
      where: { id: assignedHabitId },
    });
    expect(archivedHabit.isArchived).toBe(true);
  });
});
