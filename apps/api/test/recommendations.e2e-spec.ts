import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomUUID } from 'node:crypto';
import { createDefaultLifeAreas, type User, type UserRole } from '@repo/db';
import {
  recommendationAcceptResponseSchema,
  recommendationListResponseSchema,
  recommendationRefreshResponseSchema,
  profileUpdateResponseSchema,
  type AiQueueJob,
} from '@repo/contracts';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { RecommendationsHandler } from '../src/recommendations/recommendations.handler';

const complete = {
  dateOfBirth: '1996-06-15',
  jobTitle: 'Designer',
  goals: ['Read more'],
  stressLevel: 4,
  sleepHours: 6.5,
  timezone: 'Asia/Beirut',
};

describe('AI recommendations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let queue: Queue<AiQueueJob>;
  const runId = randomUUID();
  const userIds: string[] = [];
  let sequence = 0;

  async function member(
    organizationId: string | null,
    role: UserRole = 'MEMBER',
  ) {
    const user = await prisma.user.create({
      data: {
        email: `e2e-recommendation-${sequence++}-${runId}@example.com`,
        name: 'Recommendation test',
        role,
        isConfirmed: true,
        organizationId,
      },
    });
    if (organizationId) {
      await prisma.organizationMembership.create({
        data: {
          userId: user.id,
          organizationId,
          role,
          status: 'ACTIVE',
        },
      });
    }
    userIds.push(user.id);
    return user;
  }
  async function tenant() {
    const user = await member(null);
    const organization = await prisma.organization.create({
      data: {
        name: 'Recommendation workspace',
        slug: `e2e-recommendation-${sequence++}-${runId}`,
        createdById: user.id,
        type: 'PERSONAL',
        status: 'ACTIVE',
      },
    });
    await createDefaultLifeAreas(prisma, organization.id);
    const updated = await prisma.user.update({
      where: { id: user.id, organizationId: null },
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
  async function waitForJob(user: User, id: string) {
    for (let attempt = 0; attempt < 150; attempt++) {
      const job = await prisma.aiJob.findFirstOrThrow({
        where: { id, organizationId: user.organizationId!, userId: user.id },
      });
      if (job.status === 'SUCCEEDED') return job;
      if (job.status === 'FAILED')
        throw new Error(job.lastError ?? 'Generation failed');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('Recommendations did not complete');
  }
  async function list(session: string, query = '') {
    const response = await request(app.getHttpServer())
      .get(`/ai/recommendations${query}`)
      .set('Cookie', session)
      .expect(200);
    return recommendationListResponseSchema.parse(response.body);
  }
  async function onboard(user: User) {
    const session = await cookie(user);
    await request(app.getHttpServer())
      .post('/profile/onboarding')
      .set('Cookie', session)
      .send(complete)
      .expect(200);
    const job = await prisma.aiJob.findFirstOrThrow({
      where: {
        organizationId: user.organizationId!,
        userId: user.id,
        jobType: 'RECOMMENDATIONS',
      },
      orderBy: { createdAt: 'desc' },
    });
    await waitForJob(user, job.id);
    const result = await list(session);
    return { session, job, result };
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
            prefix: `e2e-recommendations-${runId}`,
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
    if (prisma)
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app?.close();
    await queue?.close();
  });

  it('onboards, completes the real queue job, returns four groups, and creates exactly one habit under concurrent acceptance', async () => {
    const user = await tenant();
    const { session, job, result } = await onboard(user);
    expect(result.latestJob).toMatchObject({ id: job.id, status: 'SUCCEEDED' });
    expect(result.groups).toHaveLength(4);
    for (const group of result.groups) {
      expect(group.recommendations).toHaveLength(3);
      expect(
        group.recommendations.every((row) => row.status === 'PENDING'),
      ).toBe(true);
    }
    const suggestion = result.groups[0]!.recommendations[0]!;
    const accepted = await Promise.all(
      [1, 2].map(() =>
        request(app.getHttpServer())
          .post(`/ai/recommendations/${suggestion.id}/accept`)
          .set('Cookie', session),
      ),
    );
    expect(accepted.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    const response = recommendationAcceptResponseSchema.parse(
      accepted.find((r) => r.status === 200)!.body,
    );
    expect(response.recommendation.acceptedHabitId).toBe(response.habit.id);
    expect(response.habit.title).toBe(suggestion.title);
    expect(response.habit.frequencyType).toBe(
      suggestion.suggestedFrequency.frequencyType,
    );
    await request(app.getHttpServer())
      .post(`/ai/recommendations/${suggestion.id}/accept`)
      .set('Cookie', session)
      .expect(409);
    expect(
      await prisma.habit.count({
        where: { organizationId: user.organizationId!, userId: user.id },
      }),
    ).toBe(1);
    // A redelivered attempt must not supersede or insert an already committed batch.
    await app.get(RecommendationsHandler).handle(job);
    expect(
      await prisma.aiRecommendation.count({
        where: {
          organizationId: user.organizationId!,
          userId: user.id,
          aiJobId: job.id,
        },
      }),
    ).toBe(12);
    expect(
      (await list(session)).groups.flatMap((group) => group.recommendations),
    ).toHaveLength(11);
  });

  it('a new profile hash supersedes pending rows, keeps accepted/dismissed rows and habits, and excludes their titles', async () => {
    const user = await tenant();
    const { session, job, result } = await onboard(user);
    const [accepted, dismissed] = result.groups[0]!.recommendations;
    const response = await request(app.getHttpServer())
      .post(`/ai/recommendations/${accepted!.id}/accept`)
      .set('Cookie', session)
      .expect(200);
    const acceptedResponse = recommendationAcceptResponseSchema.parse(
      response.body,
    );
    const habitBefore = await prisma.habit.findFirstOrThrow({
      where: {
        id: acceptedResponse.habit.id,
        organizationId: user.organizationId!,
        userId: user.id,
      },
    });
    await request(app.getHttpServer())
      .post(`/ai/recommendations/${dismissed!.id}/dismiss`)
      .set('Cookie', session)
      .expect(200);
    const update = await request(app.getHttpServer())
      .put('/profile')
      .set('Cookie', session)
      .send({ goals: ['Improve sleep'] })
      .expect(200);
    expect(profileUpdateResponseSchema.parse(update.body).refreshQueued).toBe(
      true,
    );
    const next = await prisma.aiJob.findFirstOrThrow({
      where: {
        organizationId: user.organizationId!,
        userId: user.id,
        jobType: 'RECOMMENDATIONS',
        id: { not: job.id },
      },
    });
    await waitForJob(user, next.id);
    const oldRows = await prisma.aiRecommendation.findMany({
      where: {
        organizationId: user.organizationId!,
        userId: user.id,
        aiJobId: job.id,
      },
    });
    expect(oldRows.filter((row) => row.status === 'SUPERSEDED')).toHaveLength(
      10,
    );
    expect(oldRows.find((row) => row.id === accepted!.id)?.status).toBe(
      'ACCEPTED',
    );
    expect(oldRows.find((row) => row.id === dismissed!.id)?.status).toBe(
      'DISMISSED',
    );
    expect(
      await prisma.habit.findFirst({
        where: {
          id: habitBefore.id,
          organizationId: user.organizationId!,
          userId: user.id,
        },
      }),
    ).toEqual(habitBefore);
    const fresh = (await list(session)).groups.flatMap(
      (group) => group.recommendations,
    );
    expect(fresh).toHaveLength(12);
    expect(fresh.map((row) => row.title)).not.toContain(accepted!.title);
    expect(fresh.map((row) => row.title)).not.toContain(dismissed!.title);
    const stored = await prisma.aiRecommendation.findMany({
      where: {
        organizationId: user.organizationId!,
        userId: user.id,
        aiJobId: next.id,
      },
    });
    expect(
      stored.every(
        (row) => row.profileTriggerHash !== oldRows[0]!.profileTriggerHash,
      ),
    ).toBe(true);
    await request(app.getHttpServer())
      .post(
        `/ai/recommendations/${oldRows.find((row) => row.status === 'SUPERSEDED')!.id}/accept`,
      )
      .set('Cookie', session)
      .expect(409);
  });

  it('filters by life area and isolates another tenant and another user in the same tenant', async () => {
    const owner = await tenant();
    const { session, result } = await onboard(owner);
    const group = result.groups[0]!;
    const id = group.recommendations[0]!.id;
    expect(
      (await list(session, `?lifeAreaId=${group.lifeArea.id}`)).groups,
    ).toHaveLength(1);
    const peer = await member(owner.organizationId);
    const outsider = await tenant();
    for (const caller of [peer, outsider]) {
      const otherSession = await cookie(caller);
      expect(
        (await list(otherSession)).groups.flatMap(
          (area) => area.recommendations,
        ),
      ).toEqual([]);
      await request(app.getHttpServer())
        .post(`/ai/recommendations/${id}/accept`)
        .set('Cookie', otherSession)
        .expect(404);
      await request(app.getHttpServer())
        .post(`/ai/recommendations/${id}/dismiss`)
        .set('Cookie', otherSession)
        .expect(404);
    }
    expect((await list(session, `?lifeAreaId=${randomUUID()}`)).groups).toEqual(
      [],
    );
  });

  it('queues only one manual refresh per ten-minute bucket and exposes cooldown and terminal job status', async () => {
    const user = await tenant();
    const { session } = await onboard(user);
    const responses = await Promise.all(
      [1, 2].map(() =>
        request(app.getHttpServer())
          .post('/ai/recommendations/refresh')
          .set('Cookie', session),
      ),
    );
    // A concurrent caller can repair the same reservation before Redis publication.
    expect(responses.some((response) => response.status === 202)).toBe(true);
    expect(
      responses.every(
        (response) => response.status === 202 || response.status === 429,
      ),
    ).toBe(true);
    expect(
      new Set(
        responses
          .filter((response) => response.status === 202)
          .map(
            (response) =>
              recommendationRefreshResponseSchema.parse(response.body).job.id,
          ),
      ).size,
    ).toBe(1);
    const response = recommendationRefreshResponseSchema.parse(
      responses.find((r) => r.status === 202)!.body,
    );
    await waitForJob(user, response.job.id);
    await request(app.getHttpServer())
      .post('/ai/recommendations/refresh')
      .set('Cookie', session)
      .expect(429);
    expect(
      await prisma.aiJob.count({
        where: {
          organizationId: user.organizationId!,
          userId: user.id,
          idempotencyKey: { startsWith: 'recommendations-' },
        },
      }),
    ).toBe(1);
    const listed = await list(session);
    expect(listed.latestJob).toMatchObject({
      id: response.job.id,
      status: 'SUCCEEDED',
    });
    expect(listed.nextRefreshAt).toEqual(response.nextRefreshAt);
    expect(
      listed.groups.flatMap((group) => group.recommendations),
    ).toHaveLength(12);
  });

  it('rolls back acceptance if its life area is no longer available', async () => {
    const user = await tenant();
    const { session, result } = await onboard(user);
    const group = result.groups[0]!;
    const suggestion = group.recommendations[0]!;
    await prisma.lifeArea.updateMany({
      where: {
        id: group.lifeArea.id,
        organizationId: user.organizationId!,
        userId: null,
      },
      data: { isArchived: true },
    });
    await request(app.getHttpServer())
      .post(`/ai/recommendations/${suggestion.id}/accept`)
      .set('Cookie', session)
      .expect(400);
    expect(
      await prisma.aiRecommendation.findFirst({
        where: {
          id: suggestion.id,
          organizationId: user.organizationId!,
          userId: user.id,
        },
      }),
    ).toMatchObject({ status: 'PENDING', acceptedHabitId: null });
    expect(
      await prisma.habit.count({
        where: { organizationId: user.organizationId!, userId: user.id },
      }),
    ).toBe(0);
  });

  it('requires authentication, restricts roles, validates identifiers/filters, and requires onboarding for manual refresh', async () => {
    const id = randomUUID();
    await request(app.getHttpServer()).get('/ai/recommendations').expect(401);
    for (const endpoint of ['refresh', `${id}/accept`, `${id}/dismiss`])
      await request(app.getHttpServer())
        .post(`/ai/recommendations/${endpoint}`)
        .expect(401);
    const user = await tenant();
    const session = await cookie(user);
    await request(app.getHttpServer())
      .post('/ai/recommendations/refresh')
      .set('Cookie', session)
      .expect(422);
    for (const query of [
      '?lifeAreaId=invalid',
      '?userId=other',
      '?organizationId=other',
    ])
      await request(app.getHttpServer())
        .get(`/ai/recommendations${query}`)
        .set('Cookie', session)
        .expect(400);
    await request(app.getHttpServer())
      .post('/ai/recommendations/invalid/accept')
      .set('Cookie', session)
      .expect(400);
    for (const role of ['COACH', 'ORG_ADMIN', 'SUPER_ADMIN'] as const) {
      const caller = await member(
        role === 'SUPER_ADMIN' ? null : user.organizationId,
        role,
      );
      const restricted = await cookie(caller);
      await request(app.getHttpServer())
        .get('/ai/recommendations')
        .set('Cookie', restricted)
        .expect(403);
      for (const endpoint of ['refresh', `${id}/accept`, `${id}/dismiss`])
        await request(app.getHttpServer())
          .post(`/ai/recommendations/${endpoint}`)
          .set('Cookie', restricted)
          .expect(403);
    }
  });
});
