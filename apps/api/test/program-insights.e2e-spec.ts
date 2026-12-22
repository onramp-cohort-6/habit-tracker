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
import { createDefaultLifeAreas, type UserRole } from '@repo/db';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { SESSION_COOKIE_NAME } from '../src/auth/session.constants';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { localDateFor } from '../src/dashboard';

// Needs Postgres and Redis: run `npm run services:init` first
describe('AI Program Insights (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let queue: Queue<AiQueueJob>;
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
    userIds.push(created.id);
    return created;
  }

  /** An ACTIVE org with a coach and `active` members who checked in today. */
  async function organization(label: string, active: number) {
    const admin = await user(null, 'ORG_ADMIN');
    const org = await prisma.organization.create({
      data: {
        name: `Insight ${label} ${runId}`,
        slug: `e2e-insight-${label}-${runId}`,
        type: 'ORGANIZATION',
        status: 'ACTIVE',
        createdById: admin.id,
      },
    });
    organizationIds.push(org.id);
    await prisma.user.update({
      where: { id: admin.id },
      data: { organizationId: org.id },
    });
    await createDefaultLifeAreas(prisma, org.id);
    const health = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId: org.id, userId: null, key: 'health' },
    });
    for (let i = 0; i < active; i++) {
      const member = await user(org.id, 'MEMBER');
      const habit = await prisma.habit.create({
        data: {
          organizationId: org.id,
          userId: member.id,
          lifeAreaId: health.id,
          title: `Secret habit ${runId}`,
          frequencyType: 'DAILY',
        },
      });
      await prisma.habitCheckIn.create({
        data: {
          organizationId: org.id,
          userId: member.id,
          habitId: habit.id,
          checkInDate: new Date(`${localDateFor(new Date(), 'UTC')}T00:00:00Z`),
          status: 'COMPLETED',
          note: `Private note ${runId}`,
        },
      });
    }
    const coach = await user(org.id, 'COACH');
    return { id: org.id, coach: await signIn(coach.id) };
  }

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
      .compile();
    app = fixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    queue = app.get(getQueueToken(AI_COACHING_QUEUE));
  }, 30000);

  afterAll(async () => {
    if (queue) await queue.obliterate({ force: true });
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
});
