import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomBytes } from 'node:crypto';
import {
  habitAdjustmentAcceptResponseSchema,
  habitAdjustmentListResponseSchema,
  habitAdjustmentResponseSchema,
  type AiQueueJob,
} from '@repo/contracts';
import { createDefaultLifeAreas, type UserRole } from '@repo/db';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { SESSION_COOKIE_NAME } from '../src/auth/session.constants';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { addDays, localDateFor } from '../src/dashboard';
import { HABIT_ADJUSTMENT_SWEEP_QUEUE } from '../src/habit-adjustments/habit-adjustments.constants';
import { HabitAdjustmentsService } from '../src/habit-adjustments/habit-adjustments.service';

// Needs Postgres and Redis: run `npm run services:init` first
describe('AI Habit Adjustments (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let queue: Queue<AiQueueJob>;
  let sweepQueue: Queue;
  let adjustmentsService: HabitAdjustmentsService;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];
  const organizationIds: string[] = [];
  let userCount = 0;

  async function signIn(userId: string) {
    return `${SESSION_COOKIE_NAME}=${await sessions.createSession(userId)}`;
  }

  async function createMember(label: string, role: UserRole = 'MEMBER') {
    const key = `${label}-${userCount++}-${runId}`;
    const user = await prisma.user.create({
      data: {
        name: `Adjust User ${label}`,
        email: `e2e-adjust-${key}@example.com`,
        role,
        timezone: 'UTC',
        isConfirmed: true,
        onboardingCompleted: true,
      },
    });
    userIds.push(user.id);
    const org = await prisma.organization.create({
      data: {
        name: `Adjust Org ${label} ${runId}`,
        slug: `e2e-adjust-${key}`,
        type: 'ORGANIZATION',
        status: 'ACTIVE',
        createdById: user.id,
      },
    });
    organizationIds.push(org.id);
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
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
    await createDefaultLifeAreas(prisma, org.id);
    const learningArea = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId: org.id, userId: null, key: 'learning' },
    });
    return {
      user: updatedUser,
      organizationId: org.id,
      learningAreaId: learningArea.id,
      cookie: await signIn(user.id),
    };
  }

  async function waitForPendingAdjustment(
    organizationId: string,
    userId: string,
    habitId: string,
  ) {
    for (let attempt = 0; attempt < 150; attempt++) {
      const record = await prisma.aiHabitAdjustment.findFirst({
        where: { organizationId, userId, habitId, status: 'PENDING' },
      });
      if (record) return record;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`No PENDING adjustment created for habit ${habitId}`);
  }

  async function seedMissedDailyHabit(
    organizationId: string,
    userId: string,
    lifeAreaId: string,
    title: string,
  ) {
    const today = localDateFor(new Date(), 'UTC');
    const habit = await prisma.habit.create({
      data: {
        organizationId,
        userId,
        lifeAreaId,
        title,
        frequencyType: 'DAILY',
        createdAt: new Date(`${addDays(today, -10)}T08:00:00.000Z`),
      },
    });
    // Complete 4 of the last 7 days so 3 days are missed once triggered.
    for (const offset of [-6, -5, -4, -3]) {
      await prisma.habitCheckIn.create({
        data: {
          organizationId,
          userId,
          habitId: habit.id,
          checkInDate: new Date(`${addDays(today, offset)}T00:00:00.000Z`),
          status: 'COMPLETED',
        },
      });
    }
    return { habit, today };
  }

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_COACH_PROVIDER)
      .useValue(new StubAiCoachProvider())
      .overrideProvider(getQueueToken(AI_COACHING_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(AI_COACHING_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-adjust-${runId}`,
          }),
      })
      .overrideProvider(getQueueToken(HABIT_ADJUSTMENT_SWEEP_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(HABIT_ADJUSTMENT_SWEEP_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-adjust-sweep-${runId}`,
          }),
      })
      .compile();

    app = fixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    queue = app.get(getQueueToken(AI_COACHING_QUEUE));
    sweepQueue = app.get(getQueueToken(HABIT_ADJUSTMENT_SWEEP_QUEUE));
    adjustmentsService = app.get(HabitAdjustmentsService);
  }, 30000);

  afterAll(async () => {
    if (queue) await queue.obliterate({ force: true });
    if (sweepQueue) await sweepQueue.obliterate({ force: true });
    if (sessions) {
      await Promise.all(
        userIds.map((id) => sessions.deleteAllUserSessions(id)),
      );
    }
    if (prisma) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.organization.deleteMany({
        where: { id: { in: organizationIds } },
      });
    }
    await app?.close();
    await queue?.close();
    await sweepQueue?.close();
  });

  const http = () => request(app.getHttpServer());

  it('requires authentication and MEMBER role', async () => {
    await http().get('/ai/adjustments').expect(401);
    const coach = await createMember('coach', 'COACH');
    const orgAdmin = await createMember('orgadmin', 'ORG_ADMIN');
    await http().get('/ai/adjustments').set('Cookie', coach.cookie).expect(403);
    await http()
      .get('/ai/adjustments')
      .set('Cookie', orgAdmin.cookie)
      .expect(403);
  });

  it('creates an adjustment via check-in hook, isolates tenants, accepts transactionally, and enforces 14-day cooldown on dismiss', async () => {
    const memberA = await createMember('a');
    const memberB = await createMember('b');

    // Flow 1: miss 3 days -> stub adjustment -> accept
    const { habit: readHabit, today } = await seedMissedDailyHabit(
      memberA.organizationId,
      memberA.user.id,
      memberA.learningAreaId,
      'Read 30 pages',
    );

    await http()
      .put(`/habits/${readHabit.id}/check-ins/${today}`)
      .set('Cookie', memberA.cookie)
      .send({ status: 'SKIPPED' })
      .expect(200);

    const createdAdjustment = await waitForPendingAdjustment(
      memberA.organizationId,
      memberA.user.id,
      readHabit.id,
    );

    // Re-triggering check-in in the same ISO week does not duplicate job or adjustment.
    await http()
      .put(`/habits/${readHabit.id}/check-ins/${addDays(today, -1)}`)
      .set('Cookie', memberA.cookie)
      .send({ status: 'SKIPPED' })
      .expect(200);

    expect(
      await prisma.aiJob.count({
        where: {
          organizationId: memberA.organizationId,
          userId: memberA.user.id,
          jobType: 'HABIT_ADJUSTMENT',
        },
      }),
    ).toBe(1);

    const listRes = await http()
      .get('/ai/adjustments')
      .set('Cookie', memberA.cookie)
      .expect(200);
    const list = habitAdjustmentListResponseSchema.parse(listRes.body);
    expect(list.adjustments).toHaveLength(1);
    expect(list.adjustments[0]!.id).toBe(createdAdjustment.id);
    expect(list.adjustments[0]!.suggestedTitle).toBe('Read 15 pages');
    expect(list.adjustments[0]!.suggestedFrequency).toEqual({
      frequencyType: 'WEEKDAYS',
    });
    expect(list.adjustments[0]!.missCountWindow).toBe(3);

    // Cross-tenant isolation: Member B cannot see, accept, or dismiss Member A's adjustment.
    const otherListRes = await http()
      .get('/ai/adjustments')
      .set('Cookie', memberB.cookie)
      .expect(200);
    expect(habitAdjustmentListResponseSchema.parse(otherListRes.body)).toEqual({
      adjustments: [],
    });
    await http()
      .post(`/ai/adjustments/${createdAdjustment.id}/accept`)
      .set('Cookie', memberB.cookie)
      .expect(404);
    await http()
      .post(`/ai/adjustments/${createdAdjustment.id}/dismiss`)
      .set('Cookie', memberB.cookie)
      .expect(404);

    // Accept transactionally archives old habit and creates new habit with parentHabitId.
    const acceptRes = await http()
      .post(`/ai/adjustments/${createdAdjustment.id}/accept`)
      .set('Cookie', memberA.cookie)
      .expect(200);
    const accepted = habitAdjustmentAcceptResponseSchema.parse(acceptRes.body);
    expect(accepted.adjustment.status).toBe('ACCEPTED');
    expect(accepted.habit.parentHabitId).toBe(readHabit.id);
    expect(accepted.habit.title).toBe('Read 15 pages');
    expect(accepted.habit.frequencyType).toBe('WEEKDAYS');

    const oldHabitAfter = await prisma.habit.findFirstOrThrow({
      where: { id: readHabit.id, organizationId: memberA.organizationId },
    });
    expect(oldHabitAfter.isArchived).toBe(true);

    // Double accept is rejected with 409.
    await http()
      .post(`/ai/adjustments/${createdAdjustment.id}/accept`)
      .set('Cookie', memberA.cookie)
      .expect(409);

    // Flow 2: dismiss sets 14-day cooldown and prevents re-enqueue.
    const { habit: waterHabit } = await seedMissedDailyHabit(
      memberA.organizationId,
      memberA.user.id,
      memberA.learningAreaId,
      'Drink 2L of water',
    );
    await http()
      .put(`/habits/${waterHabit.id}/check-ins/${today}`)
      .set('Cookie', memberA.cookie)
      .send({ status: 'SKIPPED' })
      .expect(200);

    const waterAdjustment = await waitForPendingAdjustment(
      memberA.organizationId,
      memberA.user.id,
      waterHabit.id,
    );

    const dismissRes = await http()
      .post(`/ai/adjustments/${waterAdjustment.id}/dismiss`)
      .set('Cookie', memberA.cookie)
      .expect(200);
    const dismissed = habitAdjustmentResponseSchema.parse(dismissRes.body);
    expect(dismissed.status).toBe('DISMISSED');
    expect(dismissed.cooldownUntil).not.toBeNull();
    const diffDays =
      (new Date(dismissed.cooldownUntil!).getTime() - Date.now()) / 86_400_000;
    expect(diffDays).toBeGreaterThan(13.9);
    expect(diffDays).toBeLessThan(14.1);

    // Sweep + check-in hook respect the cooldown (still only 1 job for waterHabit).
    await adjustmentsService.runDailySweep();
    await http()
      .put(`/habits/${waterHabit.id}/check-ins/${addDays(today, -1)}`)
      .set('Cookie', memberA.cookie)
      .send({ status: 'SKIPPED' })
      .expect(200);

    const jobsAfterDismiss = await prisma.aiJob.count({
      where: {
        organizationId: memberA.organizationId,
        userId: memberA.user.id,
        jobType: 'HABIT_ADJUSTMENT',
      },
    });
    expect(jobsAfterDismiss).toBe(2);

    const finalListRes = await http()
      .get('/ai/adjustments')
      .set('Cookie', memberA.cookie)
      .expect(200);
    expect(habitAdjustmentListResponseSchema.parse(finalListRes.body)).toEqual({
      adjustments: [],
    });
  }, 30000);
});
