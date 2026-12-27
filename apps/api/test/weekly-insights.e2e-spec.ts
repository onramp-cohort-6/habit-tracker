import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomUUID } from 'node:crypto';
import { createDefaultLifeAreas, type AiJob, type User } from '@repo/db';
import {
  memberDashboardResponseSchema,
  weeklyInsightGetResponseSchema,
  weeklyInsightRefreshResponseSchema,
} from '@repo/contracts';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { addDays, localDateFor } from '../src/dashboard';
import { toUtcMidnight } from '../src/habits/habit-mapper';
import { WeeklyInsightsHandler } from '../src/weekly-insights/weekly-insights.handler';
import { WeeklyInsightsScheduler } from '../src/weekly-insights/weekly-insights.scheduler';
import {
  weeklyInsightKey,
  weeklyInsightWeek,
} from '../src/weekly-insights/weekly-insight-week';
import {
  WEEKLY_INSIGHT_SCHEDULE_ID,
  WEEKLY_INSIGHT_SCHEDULE_QUEUE,
} from '../src/weekly-insights/weekly-insights.constants';

describe('AI weekly insights (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let queue: Queue;
  let scheduleQueue: Queue;
  const runId = randomUUID();
  const userIds: string[] = [];
  const provider = new StubAiCoachProvider();
  const generate = jest.spyOn(provider, 'generateWeeklyInsight');

  async function member(
    organizationId?: string,
    role: User['role'] = 'MEMBER',
  ) {
    const user = await prisma.user.create({
      data: {
        email: `weekly-${userIds.length}-${runId}@example.com`,
        name: 'PRIVATE NAME',
        role,
        isConfirmed: true,
        timezone: 'Asia/Beirut',
        onboardingCompleted: true,
        organizationId,
      },
    });
    userIds.push(user.id);
    if (organizationId) {
      await prisma.organizationMembership.create({
        data: {
          userId: user.id,
          organizationId,
          role,
          status: 'ACTIVE',
        },
      });
      return user;
    }
    const org = await prisma.organization.create({
      data: {
        name: 'Weekly insight test',
        slug: `weekly-${user.id}`,
        type: 'PERSONAL',
        status: 'ACTIVE',
        createdById: user.id,
      },
    });
    await createDefaultLifeAreas(prisma, org.id);
    const updated = await prisma.user.update({
      where: { id: user.id, organizationId: null },
      data: { organizationId: org.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId: org.id,
        role,
        status: 'ACTIVE',
      },
    });
    return updated;
  }
  async function session(user: User) {
    return `cadence_session=${await sessions.createSession(user.id)}`;
  }
  async function get(cookie: string) {
    const result = await request(app.getHttpServer())
      .get('/ai/weekly-insight')
      .set('Cookie', cookie)
      .expect(200);
    return weeklyInsightGetResponseSchema.parse(result.body);
  }
  async function refresh(cookie: string) {
    const result = await request(app.getHttpServer())
      .post('/ai/weekly-insight/refresh')
      .set('Cookie', cookie)
      .expect(202);
    return weeklyInsightRefreshResponseSchema.parse(result.body);
  }
  async function waitForJob(
    user: User,
    id: string,
    status = 'SUCCEEDED',
  ): Promise<AiJob> {
    for (let i = 0; i < 150; i++) {
      const row = await prisma.aiJob.findFirstOrThrow({
        where: { id, organizationId: user.organizationId!, userId: user.id },
      });
      if (row.status === status) return row;
      if (row.status === 'FAILED' && status !== 'FAILED')
        throw new Error(row.lastError ?? 'Generation failed');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Job did not reach ${status}`);
  }

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_COACH_PROVIDER)
      .useValue(provider)
      .overrideProvider(getQueueToken(AI_COACHING_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(AI_COACHING_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-weekly-ai-${runId}`,
          }),
      })
      .overrideProvider(getQueueToken(WEEKLY_INSIGHT_SCHEDULE_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(WEEKLY_INSIGHT_SCHEDULE_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-weekly-schedule-${runId}`,
          }),
      })
      .compile();
    app = fixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    queue = app.get(getQueueToken(AI_COACHING_QUEUE));
    scheduleQueue = app.get(getQueueToken(WEEKLY_INSIGHT_SCHEDULE_QUEUE));
  }, 30000);

  afterAll(async () => {
    if (queue) await queue.obliterate({ force: true });
    if (scheduleQueue) await scheduleQueue.obliterate({ force: true });
    if (sessions)
      await Promise.all(
        userIds.map((id) => sessions.deleteAllUserSessions(id)),
      );
    // Test-owned members must leave their organizations before their creators.
    for (const id of [...userIds].reverse()) {
      const owner = await prisma.user.findFirst({ where: { id } });
      if (owner)
        await prisma.user.deleteMany({
          where: { id, organizationId: owner.organizationId },
        });
    }
    await app?.close();
    await queue?.close();
    await scheduleQueue?.close();
  });

  it('generates real J2 numbers, excludes PII, and keeps one job and row after concurrent refreshes', async () => {
    const user = await member();
    const cookie = await session(user);
    const organizationId = user.organizationId!;
    const today = localDateFor(new Date(), user.timezone);
    const areas = await prisma.lifeArea.findMany({ where: { organizationId } });
    const counts: Record<string, number> = {
      career: 7,
      health: 5,
      social: 3,
      learning: 6,
    };
    for (const area of areas) {
      const habit = await prisma.habit.create({
        data: {
          organizationId,
          userId: user.id,
          lifeAreaId: area.id,
          title: 'PRIVATE TITLE',
          notes: 'PRIVATE HABIT NOTES',
          frequencyType: 'DAILY',
        },
      });
      await prisma.habitCheckIn.createMany({
        data: Array.from({ length: counts[area.key!]! }, (_, index) => ({
          organizationId,
          userId: user.id,
          habitId: habit.id,
          checkInDate: toUtcMidnight(addDays(today, -index)),
          status: 'COMPLETED' as const,
          note: 'PRIVATE CHECK-IN NOTE',
        })),
      });
    }
    generate.mockClear();
    const results = await Promise.all([
      refresh(cookie),
      refresh(cookie),
      refresh(cookie),
    ]);
    expect(new Set(results.map((result) => result.job.id)).size).toBe(1);
    const job = await waitForJob(user, results[0].job.id);
    const result = await get(cookie);
    const dashboard = await request(app.getHttpServer())
      .get('/dashboard/member')
      .set('Cookie', cookie)
      .expect(200);
    expect(result.insight?.weakestLifeArea).toBe('social');
    expect(result.insight?.metricsSnapshot.areaCompletionRates).toEqual(
      Object.fromEntries(
        memberDashboardResponseSchema
          .parse(dashboard.body)
          .lifeAreaCompletions.map((area) => [
            area.key,
            area.completionPercent,
          ]),
      ),
    );
    expect(result.insight?.summaryParagraph).toContain('43%');
    expect(generate).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(generate.mock.calls[0])).not.toMatch(
      /PRIVATE|notes|title|email|name|@example/,
    );
    await app.get(WeeklyInsightsHandler).handle(job);
    expect(generate).toHaveBeenCalledTimes(1);
    await refresh(cookie);
    expect(
      await prisma.aiWeeklyInsight.count({
        where: { organizationId, userId: user.id },
      }),
    ).toBe(1);
    expect(
      await prisma.aiJob.count({
        where: { organizationId, userId: user.id, jobType: 'WEEKLY_INSIGHT' },
      }),
    ).toBe(1);
  });

  it('falls back to the latest prior week until the current week is generated', async () => {
    const user = await member();
    const cookie = await session(user);
    const current = weeklyInsightWeek(new Date());
    const previous = addDays(current, -7);
    const context = {
      weekStartDate: previous,
      periodStart: addDays(previous, -6),
      periodEnd: previous,
      areaCompletionRates: { career: 0, health: 0, social: 0, learning: 0 },
      weakestLifeArea: 'career' as const,
      activeStreaks: [],
    };
    const old = await prisma.aiWeeklyInsight.create({
      data: {
        organizationId: user.organizationId!,
        userId: user.id,
        weekStartDate: toUtcMidnight(previous),
        summaryParagraph:
          'Your career completion was 0%. Start with a small step.',
        metricsSnapshot: context,
      },
    });
    expect((await get(cookie)).insight?.id).toBe(old.id);
    const next = await refresh(cookie);
    await waitForJob(user, next.job.id);
    expect((await get(cookie)).insight?.weekStartDate).toBe(current);
    expect(
      await prisma.aiWeeklyInsight.count({
        where: { organizationId: user.organizationId!, userId: user.id },
      }),
    ).toBe(2);
  });

  it('retries a failed generation explicitly without creating another job or weekly row', async () => {
    const user = await member();
    const cookie = await session(user);
    generate.mockClear();
    generate
      .mockRejectedValueOnce(new Error('Model offline'))
      .mockRejectedValueOnce(new Error('Model offline'))
      .mockRejectedValueOnce(new Error('Model offline'));
    const result = await refresh(cookie);
    const failed = await waitForJob(user, result.job.id, 'FAILED');
    expect(failed.attempts).toBe(3);
    expect(failed.lastError).toBe('Model offline');
    for (let i = 0; i < 30; i++) {
      if (
        (await (await queue.getJob(failed.idempotencyKey))?.getState()) ===
        'failed'
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const retries = await Promise.all([refresh(cookie), refresh(cookie)]);
    expect(retries.every((retry) => retry.job.id === failed.id)).toBe(true);
    await waitForJob(user, failed.id);
    expect(generate).toHaveBeenCalledTimes(4);
    expect(
      await prisma.aiJob.count({
        where: {
          organizationId: user.organizationId!,
          userId: user.id,
          jobType: 'WEEKLY_INSIGHT',
        },
      }),
    ).toBe(1);
    expect(
      await prisma.aiWeeklyInsight.count({
        where: { organizationId: user.organizationId!, userId: user.id },
      }),
    ).toBe(1);
  });

  it('enforces user, tenant, role, authentication, and onboarding boundaries', async () => {
    const owner = await member();
    const cookie = await session(owner);
    const result = await refresh(cookie);
    await waitForJob(owner, result.job.id);
    const sameOrg = await member(owner.organizationId!);
    const otherOrg = await member();
    expect((await get(await session(sameOrg))).insight).toBeNull();
    expect((await get(await session(otherOrg))).insight).toBeNull();
    const coach = await member(owner.organizationId!, 'COACH');
    await request(app.getHttpServer())
      .get('/ai/weekly-insight')
      .set('Cookie', await session(coach))
      .expect(403);
    await request(app.getHttpServer())
      .post('/ai/weekly-insight/refresh')
      .set('Cookie', await session(coach))
      .expect(403);
    await request(app.getHttpServer()).get('/ai/weekly-insight').expect(401);
    await prisma.user.updateMany({
      where: { id: sameOrg.id, organizationId: sameOrg.organizationId },
      data: { onboardingCompleted: false },
    });
    await request(app.getHttpServer())
      .post('/ai/weekly-insight/refresh')
      .set('Cookie', await session(sameOrg))
      .expect(422);
  });

  it('stores one repeatable UTC schedule with the next Monday at 06:00', async () => {
    const scheduler = app.get(WeeklyInsightsScheduler);
    await scheduler.register();
    await scheduler.register();
    const schedules = await scheduleQueue.getJobSchedulers();
    expect(schedules).toHaveLength(1);
    const scheduled = await scheduleQueue.getJobScheduler(
      WEEKLY_INSIGHT_SCHEDULE_ID,
    );
    expect(scheduled).toMatchObject({ pattern: '0 0 6 * * 1', tz: 'UTC' });
    const next = new Date(scheduled!.next!);
    expect(next.getUTCDay()).toBe(1);
    expect(next.getUTCHours()).toBe(6);
    expect(next.getUTCMinutes()).toBe(0);
    expect(weeklyInsightKey('org', 'user', weeklyInsightWeek(next))).toMatch(
      /weekly-insight-org-user-\d{4}-\d{2}-\d{2}/,
    );
  });
});
