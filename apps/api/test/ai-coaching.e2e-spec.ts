import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomUUID } from 'node:crypto';
import {
  aiJobStatusListResponseSchema,
  type AiQueueJob,
} from '@repo/contracts';
import type { User } from '@repo/db';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { AiJobsService } from '../src/ai-coaching/ai-jobs.service';
import { AiHandlerRegistry } from '../src/ai-coaching/ai-handler-registry.service';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { RecommendationsHandler } from '../src/recommendations/recommendations.handler';

describe('AI coaching backbone (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jobs: AiJobsService;
  let queue: Queue<AiQueueJob>;
  let sessions: SessionService;
  const runId = randomUUID();
  const userIds: string[] = [];
  const calls = new Map<string, number>();

  async function tenant(label: string) {
    const user = await prisma.user.create({
      data: {
        email: `e2e-ai-${label}-${runId}@example.com`,
        name: 'AI test member',
        isConfirmed: true,
      },
    });
    userIds.push(user.id);
    const organization = await prisma.organization.create({
      data: {
        name: 'AI test organization',
        slug: `e2e-ai-${label}-${runId}`,
        type: 'ORGANIZATION',
        status: 'ACTIVE',
        createdById: user.id,
      },
    });
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { organizationId: organization.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId: organization.id,
        role: user.role,
        status: 'ACTIVE',
      },
    });
    return updated;
  }

  async function cookie(user: User) {
    return `cadence_session=${await sessions.createSession(user.id)}`;
  }

  async function waitForJob(
    organizationId: string,
    id: string,
    status: 'SUCCEEDED' | 'FAILED',
  ) {
    for (let attempt = 0; attempt < 150; attempt++) {
      const record = await prisma.aiJob.findFirstOrThrow({
        where: { id, organizationId },
      });
      if (record.status === status) return record;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`AI job did not reach ${status}`);
  }

  beforeAll(async () => {
    // A distinct prefix prevents another local API worker from consuming test jobs.
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      // Isolate queue lifecycle tests from the feature handler registered in AppModule.
      .overrideProvider(RecommendationsHandler)
      .useValue({})
      .overrideProvider(AI_COACH_PROVIDER)
      .useValue(new StubAiCoachProvider())
      .overrideProvider(getQueueToken(AI_COACHING_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(AI_COACHING_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-ai-${runId}`,
          }),
      })
      .compile();
    app = fixture.createNestApplication();
    setupApp(app);
    const registry = app.get(AiHandlerRegistry);
    registry.register('RECOMMENDATIONS', (job) => {
      calls.set(job.id, (calls.get(job.id) ?? 0) + 1);
      if (
        job.payload &&
        typeof job.payload === 'object' &&
        'fail' in job.payload
      )
        throw new Error('E2E generation failure');
      return Promise.resolve();
    });
    await app.init();
    prisma = app.get(PrismaService);
    jobs = app.get(AiJobsService);
    sessions = app.get(SessionService);
    queue = app.get(getQueueToken(AI_COACHING_QUEUE));
  }, 30000);

  afterAll(async () => {
    // This queue prefix and all listed users belong exclusively to this test run.
    if (queue) await queue.obliterate({ force: true });
    if (sessions)
      await Promise.all(
        userIds.map((id) => sessions.deleteAllUserSessions(id)),
      );
    if (prisma)
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app?.close();
    await queue?.close();
  });

  it('inserts and executes exactly one job for concurrent duplicate enqueues', async () => {
    const user = await tenant('dedup');
    const key = `${user.organizationId}-dedup`;
    const results = await Promise.all(
      Array.from({ length: 3 }, () =>
        jobs.enqueue('RECOMMENDATIONS', user.organizationId!, user.id, {}, key),
      ),
    );
    expect(new Set(results.map((row) => row.id)).size).toBe(1);
    const record = await waitForJob(
      user.organizationId!,
      results[0]!.id,
      'SUCCEEDED',
    );
    expect(
      await prisma.aiJob.count({
        where: { organizationId: user.organizationId!, idempotencyKey: key },
      }),
    ).toBe(1);
    expect(calls.get(record.id)).toBe(1);
    expect(record.attempts).toBe(1);
    await jobs.enqueue(
      'RECOMMENDATIONS',
      user.organizationId!,
      user.id,
      {},
      key,
    );
    expect(calls.get(record.id)).toBe(1);
  });

  it('lets BullMQ retry three times, then persists FAILED and lastError', async () => {
    const user = await tenant('retry');
    const record = await jobs.enqueue(
      'RECOMMENDATIONS',
      user.organizationId!,
      user.id,
      { fail: true },
      `${user.organizationId}-retry`,
    );
    const failed = await waitForJob(user.organizationId!, record.id, 'FAILED');
    expect(failed).toMatchObject({
      attempts: 3,
      lastError: 'E2E generation failure',
    });
    expect(failed.processedAt).not.toBeNull();
    expect(calls.get(record.id)).toBe(3);
  }, 20000);

  it('requires authentication for polling', async () => {
    await request(app.getHttpServer()).get('/ai/jobs/status').expect(401);
  });

  it('isolates polling by organization, user, role and in-flight state', async () => {
    await queue.pause();
    const a = await tenant('poll-a');
    const b = await tenant('poll-b');
    const coach = await prisma.user.create({
      data: {
        email: `e2e-ai-coach-${runId}@example.com`,
        name: 'AI test coach',
        isConfirmed: true,
        role: 'COACH',
        organizationId: a.organizationId,
      },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: coach.id,
        organizationId: a.organizationId!,
        role: 'COACH',
        status: 'ACTIVE',
      },
    });
    userIds.push(coach.id);
    const own = await jobs.enqueue(
      'RECOMMENDATIONS',
      a.organizationId!,
      a.id,
      {},
      `${a.organizationId}-poll-own`,
    );
    await jobs.enqueue(
      'RECOMMENDATIONS',
      b.organizationId!,
      b.id,
      {},
      `${b.organizationId}-poll-other`,
    );
    const program = await jobs.enqueue(
      'PROGRAM_INSIGHT',
      a.organizationId!,
      null,
      {},
      `${a.organizationId}-poll-program`,
    );
    const response = await request(app.getHttpServer())
      .get('/ai/jobs/status')
      .set('Cookie', await cookie(a))
      .expect(200);
    const result = aiJobStatusListResponseSchema.parse(response.body);
    expect(result.jobs).toEqual([
      { id: own.id, jobType: 'RECOMMENDATIONS', status: 'QUEUED' },
    ]);
    const orgAdmin = await prisma.user.create({
      data: {
        email: `e2e-ai-orgadmin-${runId}@example.com`,
        name: 'AI test org admin',
        organizationId: a.organizationId,
        isConfirmed: true,
        role: 'ORG_ADMIN',
      },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: orgAdmin.id,
        organizationId: a.organizationId!,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
      },
    });
    userIds.push(orgAdmin.id);
    const coachResponse = await request(app.getHttpServer())
      .get('/ai/jobs/status')
      .set('Cookie', await cookie(coach))
      .expect(200);
    expect(
      aiJobStatusListResponseSchema.parse(coachResponse.body).jobs,
    ).toEqual([]);
    const orgAdminResponse = await request(app.getHttpServer())
      .get('/ai/jobs/status')
      .set('Cookie', await cookie(orgAdmin))
      .expect(200);
    expect(
      aiJobStatusListResponseSchema.parse(orgAdminResponse.body).jobs,
    ).toEqual([
      { id: program.id, jobType: 'PROGRAM_INSIGHT', status: 'QUEUED' },
    ]);
    expect(JSON.stringify(orgAdminResponse.body)).not.toContain('payload');
    const admin = await prisma.user.create({
      data: {
        email: `e2e-ai-admin-${runId}@example.com`,
        name: 'AI test platform admin',
        isConfirmed: true,
        role: 'SUPER_ADMIN',
      },
    });
    userIds.push(admin.id);
    await request(app.getHttpServer())
      .get('/ai/jobs/status')
      .set('Cookie', await cookie(admin))
      .expect(403);
  });
});
