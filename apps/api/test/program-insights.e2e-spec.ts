import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomBytes } from 'node:crypto';
import {
  programInsightGenerateResponseSchema,
  programInsightListResponseSchema,
  type AiQueueJob,
} from '@repo/contracts';
import {
  createDefaultLifeAreas,
  type OrganizationStatus,
  type Prisma,
  type UserRole,
} from '@repo/db';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { SESSION_COOKIE_NAME } from '../src/auth/session.constants';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { localDateFor } from '../src/dashboard';
import {
  PROGRAM_INSIGHT_SCHEDULE_ID,
  PROGRAM_INSIGHT_SCHEDULE_QUEUE,
} from '../src/program-insights/program-insights.constants';
import { ProgramInsightsScheduler } from '../src/program-insights/program-insights.scheduler';
import { ProgramInsightsService } from '../src/program-insights/program-insights.service';

// Needs Postgres and Redis: run `npm run services:init` first
describe('AI Program Insights (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let queue: Queue<AiQueueJob>;
  let scheduleQueue: Queue;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];
  const organizationIds: string[] = [];
  let userCount = 0;

  async function signIn(userId: string) {
    return `${SESSION_COOKIE_NAME}=${await sessions.createSession(userId)}`;
  }

  async function user(organizationId: string | null, role: UserRole) {
    const created = await prisma.user.create({
      data: {
        name: `Insight Person ${userCount}`,
        email: `e2e-insight-${userCount++}-${runId}@example.com`,
        role,
        isConfirmed: true,
        organizationId,
      },
    });
    if (organizationId) {
      await prisma.organizationMembership.create({
        data: {
          userId: created.id,
          organizationId,
          role,
          status: 'ACTIVE',
        },
      });
    }
    userIds.push(created.id);
    return created;
  }

  /** An org with a coach and `active` members who checked in today. */
  async function organization(
    label: string,
    active: number,
    status: OrganizationStatus = 'ACTIVE',
  ) {
    const admin = await user(null, 'ORG_ADMIN');
    const org = await prisma.organization.create({
      data: {
        name: `Insight ${label} ${runId}`,
        slug: `e2e-insight-${label}-${runId}`,
        type: 'ORGANIZATION',
        status,
        createdById: admin.id,
      },
    });
    organizationIds.push(org.id);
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
    const coach = await user(org.id, 'COACH');
    for (let i = 0; i < active; i++) {
      const m = await activeMember(org.id, health.id);
      await prisma.coachMemberAssignment.create({
        data: { organizationId: org.id, coachId: coach.id, memberId: m.id },
      });
    }
    return {
      id: org.id,
      healthId: health.id,
      admin: await signIn(admin.id),
      coachId: coach.id,
      coach: await signIn(coach.id),
    };
  }

  async function activeMember(organizationId: string, lifeAreaId: string) {
    const member = await user(organizationId, 'MEMBER');
    const habit = await prisma.habit.create({
      data: {
        organizationId,
        userId: member.id,
        lifeAreaId,
        title: `Secret habit ${runId}`,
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
        note: `Private note ${runId}`,
      },
    });
    return member;
  }

  /**
   * The real scheduler and its real filter, limited to this test's
   * organizations so a run never queues jobs for other local data.
   */
  function scheduler() {
    const scoped = {
      organization: {
        findMany: (args: Prisma.OrganizationFindManyArgs) =>
          prisma.organization.findMany({
            ...args,
            where: { AND: [args.where ?? {}, { id: { in: organizationIds } }] },
          }),
      },
    } as unknown as PrismaService;
    return new ProgramInsightsScheduler(
      scoped,
      app.get(ProgramInsightsService),
      scheduleQueue,
    );
  }

  const programJobs = (organizationId: string) =>
    prisma.aiJob.findMany({
      where: { organizationId, jobType: 'PROGRAM_INSIGHT' },
    });

  async function waitForInsight(organizationId: string) {
    for (let attempt = 0; attempt < 150; attempt++) {
      const insight = await prisma.aiProgramInsight.findFirst({
        where: { organizationId },
      });
      if (insight) return insight;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('No program insight was stored');
  }

  beforeAll(async () => {
    // A distinct prefix keeps a running local API worker away from test jobs.
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_COACH_PROVIDER)
      .useValue(new StubAiCoachProvider())
      .overrideProvider(getQueueToken(AI_COACHING_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(AI_COACHING_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-insight-${runId}`,
          }),
      })
      .overrideProvider(getQueueToken(PROGRAM_INSIGHT_SCHEDULE_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(PROGRAM_INSIGHT_SCHEDULE_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-insight-${runId}`,
          }),
      })
      .compile();
    app = fixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    queue = app.get(getQueueToken(AI_COACHING_QUEUE));
    scheduleQueue = app.get(getQueueToken(PROGRAM_INSIGHT_SCHEDULE_QUEUE));
  }, 30000);

  afterAll(async () => {
    if (queue) await queue.obliterate({ force: true });
    if (scheduleQueue) await scheduleQueue.obliterate({ force: true });
    if (sessions)
      await Promise.all(
        userIds.map((id) => sessions.deleteAllUserSessions(id)),
      );
    if (prisma) {
      // Users first: organizations still reference them as creators.
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.organization.deleteMany({
        where: { id: { in: organizationIds } },
      });
    }
    await app?.close();
    await queue?.close();
    await scheduleQueue?.close();
  });

  const http = () => request(app.getHttpServer());

  it('requires a session and a coach or admin role', async () => {
    await http().get('/ai/program-insights').expect(401);
    const org = await organization('roles', 0);
    const member = await user(org.id, 'MEMBER');
    const cookie = await signIn(member.id);
    await http().get('/ai/program-insights').set('Cookie', cookie).expect(403);
    await http()
      .post('/ai/program-insights/generate')
      .set('Cookie', cookie)
      .expect(403);
  });

  it('refuses to generate when fewer than 5 members are active', async () => {
    const org = await organization('small', 4);
    await http()
      .post('/ai/program-insights/generate')
      .set('Cookie', org.coach)
      .expect(422);
    expect(
      await prisma.aiJob.count({ where: { organizationId: org.id } }),
    ).toBe(0);
  });

  it('generates once per hour from aggregates only, visible to its org only', async () => {
    const org = await organization('busy', 5);
    const other = await organization('other', 0);

    const generated = await http()
      .post('/ai/program-insights/generate')
      .set('Cookie', org.coach)
      .expect(202);
    const { job } = programInsightGenerateResponseSchema.parse(generated.body);
    expect(job.jobType).toBe('PROGRAM_INSIGHT');

    // The hourly limit: a second request is rejected
    await http()
      .post('/ai/program-insights/generate')
      .set('Cookie', org.coach)
      .expect(429);

    const insight = await waitForInsight(org.id);
    expect(insight.activeMemberCount).toBe(5);
    expect(insight.aiJobId).toBe(job.id);
    expect(insight.summaryMarkdown).toContain('5 participants');
    const stored = JSON.stringify([insight.aggregateSnapshot, job]);
    expect(stored).not.toContain(runId);
    expect(stored).not.toContain('@');

    const listed = await http()
      .get('/ai/program-insights')
      .set('Cookie', org.coach)
      .expect(200);
    const list = programInsightListResponseSchema.parse(listed.body);
    expect(list.insights).toHaveLength(1);
    expect(list.insights[0]!.summaryMarkdown).toBe(insight.summaryMarkdown);
    expect(list.latestJob?.id).toBe(job.id);
    expect(list.nextGenerationAt).not.toBeNull();

    const otherList = await http()
      .get('/ai/program-insights')
      .set('Cookie', other.coach)
      .expect(200);
    expect(programInsightListResponseSchema.parse(otherList.body)).toEqual({
      insights: [],
      latestJob: null,
      nextGenerationAt: null,
    });
  }, 30000);

  it('schedules one insight per eligible organization per week, beside the manual button', async () => {
    const eligible = await organization('weekly', 5);
    const small = await organization('weekly-small', 4);
    const pending = await organization('weekly-pending', 5, 'PENDING');
    const suspended = await organization('weekly-suspended', 5, 'SUSPENDED');
    const monday = new Date('2026-12-21T06:00:00Z');

    await scheduler().enqueueOrganizations(monday);
    const insight = await waitForInsight(eligible.id);
    expect(insight.activeMemberCount).toBe(5);
    expect(JSON.stringify(insight.aggregateSnapshot)).not.toContain(runId);

    // The same week again, with different numbers: still one job
    await activeMember(eligible.id, eligible.healthId);
    await scheduler().enqueueOrganizations(new Date('2026-12-27T23:59:00Z'));
    expect(await programJobs(eligible.id)).toHaveLength(1);
    for (const skipped of [small, pending, suspended])
      expect(await programJobs(skipped.id)).toHaveLength(0);

    // The scheduled org-wide insight is visible to ORG_ADMIN (not COACH)
    // and leaves the manual request free
    const adminListed = await http()
      .get('/ai/program-insights')
      .set('Cookie', eligible.admin)
      .expect(200);
    const adminList = programInsightListResponseSchema.parse(adminListed.body);
    expect(adminList.insights.map((item) => item.id)).toEqual([insight.id]);
    expect(adminList.nextGenerationAt).toBeNull();

    const coachListed = await http()
      .get('/ai/program-insights')
      .set('Cookie', eligible.coach)
      .expect(200);
    const coachList = programInsightListResponseSchema.parse(coachListed.body);
    expect(coachList.insights).toEqual([]);
    expect(coachList.nextGenerationAt).toBeNull();
    await http()
      .post('/ai/program-insights/generate')
      .set('Cookie', eligible.coach)
      .expect(202);
    await http()
      .post('/ai/program-insights/generate')
      .set('Cookie', eligible.coach)
      .expect(429);

    // The next week gets its own job
    await scheduler().enqueueOrganizations(new Date('2026-12-28T06:00:00Z'));
    expect(await programJobs(eligible.id)).toHaveLength(3);
  }, 30000);

  it('stores one repeatable schedule for Monday 06:00 UTC', async () => {
    await scheduler().register();
    await scheduler().register();
    expect(await scheduleQueue.getJobSchedulers()).toHaveLength(1);
    const schedule = await scheduleQueue.getJobScheduler(
      PROGRAM_INSIGHT_SCHEDULE_ID,
    );
    expect(schedule).toMatchObject({ pattern: '0 0 6 * * 1', tz: 'UTC' });
    const next = new Date(schedule!.next!);
    expect([next.getUTCDay(), next.getUTCHours()]).toEqual([1, 6]);
  });
});
