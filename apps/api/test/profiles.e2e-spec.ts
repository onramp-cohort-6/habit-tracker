import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types';
import { randomUUID } from 'node:crypto';
import {
  profileResponseSchema,
  profileUpdateResponseSchema,
  recommendationJobPayloadSchema,
  userResponseSchema,
  type AiQueueJob,
} from '@repo/contracts';
import type { User } from '@repo/db';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { AiJobsService } from '../src/ai-coaching/ai-jobs.service';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { computeTriggerHash } from '../src/profiles/trigger-hash';

describe('Profiles and onboarding (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let jobs: AiJobsService;
  let queue: Queue<AiQueueJob>;
  const runId = randomUUID();
  const userIds: string[] = [];
  const complete = {
    dateOfBirth: '1998-01-10',
    jobTitle: 'Designer',
    goals: ['Read more', 'Stay active'],
    stressLevel: 4,
    sleepHours: 7.25,
    timezone: 'Asia/Beirut',
    bio: 'My private profile',
  };

  async function tenant(label: string) {
    const user = await prisma.user.create({
      data: {
        name: 'Profile test member',
        email: `e2e-profile-${label}-${runId}@example.com`,
        isConfirmed: true,
      },
    });
    userIds.push(user.id);
    const org = await prisma.organization.create({
      data: {
        name: 'Profile test organization',
        slug: `e2e-profile-${label}-${runId}`,
        type: 'ORGANIZATION',
        status: 'ACTIVE',
        createdById: user.id,
      },
    });
    const updated = await prisma.user.update({
      where: { id: user.id, organizationId: null },
      data: { organizationId: org.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId: org.id,
        role: user.role,
        status: 'ACTIVE',
      },
    });
    return updated;
  }

  async function cookie(user: User) {
    return `cadence_session=${await sessions.createSession(user.id)}`;
  }

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_COACH_PROVIDER)
      .useValue(new StubAiCoachProvider())
      .overrideProvider(getQueueToken(AI_COACHING_QUEUE))
      .useFactory({
        factory: async () => {
          const isolated = new Queue<AiQueueJob>(AI_COACHING_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-profile-${runId}`,
          });
          // Y6 owns the recommendation handler; inspect real enqueueing without consumption.
          await isolated.pause();
          return isolated;
        },
      })
      .compile();
    app = fixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    jobs = app.get(AiJobsService);
    queue = app.get<Queue<AiQueueJob>>(getQueueToken(AI_COACHING_QUEUE));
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

  it('requires a session on every endpoint', async () => {
    await request(app.getHttpServer()).get('/profile').expect(401);
    await request(app.getHttpServer())
      .put('/profile')
      .send({ bio: 'Edited' })
      .expect(401);
    await request(app.getHttpServer())
      .post('/profile/onboarding')
      .send(complete)
      .expect(401);
  });

  it('returns defaults for a member without creating a profile', async () => {
    const user = await tenant('empty');
    const response = await request(app.getHttpServer())
      .get('/profile')
      .set('Cookie', await cookie(user))
      .expect(200);
    expect(profileResponseSchema.parse(response.body)).toMatchObject({
      goals: [],
      jobTitle: null,
      dateOfBirth: null,
      sleepHours: null,
      timezone: 'UTC',
      onboardingCompleted: false,
    });
    expect(
      await prisma.userProfile.count({
        where: { organizationId: user.organizationId!, userId: user.id },
      }),
    ).toBe(0);
  });

  it('atomically saves onboarding and publishes the refresh after commit; auth/me exposes the updated flags', async () => {
    const user = await tenant('onboarding');
    const session = await cookie(user);
    const enqueue = jobs.enqueue.bind(jobs) as AiJobsService['enqueue'];
    const publish = jest
      .spyOn(jobs, 'enqueue')
      .mockImplementationOnce(async (...args) => {
        const saved = await prisma.userProfile.findFirstOrThrow({
          where: { organizationId: user.organizationId!, userId: user.id },
        });
        expect(saved.triggerHash).toBe(
          recommendationJobPayloadSchema.parse(args[3]).triggerHash,
        );
        return enqueue(...args);
      });
    try {
      const response = await request(app.getHttpServer())
        .post('/profile/onboarding')
        .set('Cookie', session)
        .send(complete)
        .expect(200);
      expect(profileUpdateResponseSchema.parse(response.body)).toMatchObject({
        refreshQueued: true,
        profile: { ...complete, phoneNumber: null, onboardingCompleted: true },
      });
    } finally {
      publish.mockRestore();
    }
    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', session)
      .expect(200);
    expect(userResponseSchema.parse(me.body)).toMatchObject({
      id: user.id,
      timezone: 'Asia/Beirut',
      onboardingCompleted: true,
    });
    const stored = await prisma.aiJob.findFirstOrThrow({
      where: { organizationId: user.organizationId!, userId: user.id },
    });
    const hash = computeTriggerHash(complete);
    expect(stored).toMatchObject({
      jobType: 'RECOMMENDATIONS',
      idempotencyKey: `rec-${user.organizationId}-${user.id}-${hash}`,
      bullmqJobId: `rec-${user.organizationId}-${user.id}-${hash}`,
      status: 'QUEUED',
      payload: { triggerHash: hash },
    });
    expect((await queue.getJob(stored.idempotencyKey))?.data).toEqual({
      aiJobId: stored.id,
      organizationId: user.organizationId,
    });
    await request(app.getHttpServer())
      .post('/profile/onboarding')
      .set('Cookie', session)
      .send(complete)
      .expect(200);
    expect(
      await prisma.aiJob.count({
        where: { organizationId: user.organizationId!, userId: user.id },
      }),
    ).toBe(1);
  });

  it('queues exactly once for concurrent identical edits and skips reordered/case-only and unrelated changes', async () => {
    const user = await tenant('updates');
    const session = await cookie(user);
    const responses = await Promise.all(
      Array.from({ length: 3 }, () =>
        request(app.getHttpServer())
          .put('/profile')
          .set('Cookie', session)
          .send(complete)
          .expect(200),
      ),
    );
    expect(
      responses
        .map(
          (response) =>
            profileUpdateResponseSchema.parse(response.body).refreshQueued,
        )
        .some(Boolean),
    ).toBe(true);
    // Concurrent callers may also repair/reuse the first pending publication.
    expect(
      await prisma.aiJob.count({
        where: { organizationId: user.organizationId!, userId: user.id },
      }),
    ).toBe(1);
    const equivalent = await request(app.getHttpServer())
      .put('/profile')
      .set('Cookie', session)
      .send({ jobTitle: ' DESIGNER ', goals: [' STAY active ', ' read MORE '] })
      .expect(200);
    expect(
      profileUpdateResponseSchema.parse(equivalent.body).refreshQueued,
    ).toBe(false);
    const unrelated = await request(app.getHttpServer())
      .put('/profile')
      .set('Cookie', session)
      .send({
        bio: 'Edited',
        phoneNumber: '+961123456',
        sleepHours: 0,
        timezone: 'UTC',
        dateOfBirth: '1999-01-01',
      })
      .expect(200);
    expect(profileUpdateResponseSchema.parse(unrelated.body)).toMatchObject({
      refreshQueued: false,
      profile: { sleepHours: 0, timezone: 'UTC', onboardingCompleted: false },
    });
    const changed = await request(app.getHttpServer())
      .put('/profile')
      .set('Cookie', session)
      .send({ stressLevel: 7 })
      .expect(200);
    expect(profileUpdateResponseSchema.parse(changed.body).refreshQueued).toBe(
      true,
    );
    expect(
      await prisma.aiJob.count({
        where: { organizationId: user.organizationId!, userId: user.id },
      }),
    ).toBe(2);
  });

  it('repairs an unpublished refresh after Redis fails without creating another job', async () => {
    const user = await tenant('retry');
    const session = await cookie(user);
    const publish = jest
      .spyOn(jobs, 'enqueue')
      .mockRejectedValueOnce(new Error('Redis unavailable'));
    try {
      await request(app.getHttpServer())
        .post('/profile/onboarding')
        .set('Cookie', session)
        .send(complete)
        .expect(503);
      const reserved = await prisma.aiJob.findFirstOrThrow({
        where: { organizationId: user.organizationId!, userId: user.id },
      });
      expect(reserved.bullmqJobId).toBeNull();
      const retried = await request(app.getHttpServer())
        .put('/profile')
        .set('Cookie', session)
        .send(complete)
        .expect(200);
      expect(
        profileUpdateResponseSchema.parse(retried.body).refreshQueued,
      ).toBe(true);
      expect(
        await prisma.aiJob.count({
          where: { organizationId: user.organizationId!, userId: user.id },
        }),
      ).toBe(1);
      expect(
        (
          await prisma.aiJob.findFirstOrThrow({
            where: { organizationId: user.organizationId!, userId: user.id },
          })
        ).bullmqJobId,
      ).toBe(reserved.idempotencyKey);
    } finally {
      publish.mockRestore();
    }
  });

  it('rolls back profile and user changes if the job cannot be reserved', async () => {
    const user = await tenant('rollback');
    const reserve = jest
      .spyOn(jobs, 'reserve')
      .mockRejectedValueOnce(new Error('Reservation unavailable'));
    try {
      await request(app.getHttpServer())
        .post('/profile/onboarding')
        .set('Cookie', await cookie(user))
        .send(complete)
        .expect(500);
      expect(
        await prisma.userProfile.count({
          where: { organizationId: user.organizationId!, userId: user.id },
        }),
      ).toBe(0);
      expect(
        await prisma.aiJob.count({
          where: { organizationId: user.organizationId!, userId: user.id },
        }),
      ).toBe(0);
      expect(
        await prisma.user.findFirstOrThrow({
          where: { id: user.id, organizationId: user.organizationId },
        }),
      ).toMatchObject({ onboardingCompleted: false, timezone: 'UTC' });
    } finally {
      reserve.mockRestore();
    }
  });

  it('isolates users across tenants and prevents coaches from selecting a member profile', async () => {
    const a = await tenant('privacy-a');
    const b = await tenant('privacy-b');
    await request(app.getHttpServer())
      .put('/profile')
      .set('Cookie', await cookie(a))
      .send({ bio: 'Secret member biography' })
      .expect(200);
    const coach = await prisma.user.create({
      data: {
        name: 'Profile test coach',
        email: `e2e-profile-coach-${runId}@example.com`,
        role: 'COACH',
        organizationId: a.organizationId,
        isConfirmed: true,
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
    for (const caller of [b, coach]) {
      const response = await request(app.getHttpServer())
        .get(`/profile?userId=${a.id}&organizationId=${a.organizationId}`)
        .set('Cookie', await cookie(caller))
        .expect(200);
      expect(profileResponseSchema.parse(response.body).bio).toBeNull();
      await request(app.getHttpServer())
        .put('/profile')
        .set('Cookie', await cookie(caller))
        .send({ bio: 'Attack', userId: a.id, organizationId: a.organizationId })
        .expect(400);
    }
    const owner = await request(app.getHttpServer())
      .get('/profile')
      .set('Cookie', await cookie(a))
      .expect(200);
    expect(profileResponseSchema.parse(owner.body).bio).toBe(
      'Secret member biography',
    );
  });

  it('rejects invalid bodies and platform accounts', async () => {
    const user = await tenant('validation');
    const session = await cookie(user);
    for (const body of [
      {},
      { goals: [] },
      { goals: Array(11).fill('Goal') },
      { stressLevel: 11 },
      { sleepHours: 25 },
      { timezone: '+02:00' },
      { timezone: 'Asia/Invented' },
      { dateOfBirth: '2999-01-01' },
      { dateOfBirth: '2026-02-29' },
    ]) {
      await request(app.getHttpServer())
        .put('/profile')
        .set('Cookie', session)
        .send(body)
        .expect(400);
    }
    await request(app.getHttpServer())
      .post('/profile/onboarding')
      .set('Cookie', session)
      .send({ bio: 'Incomplete' })
      .expect(400);
    const admin = await prisma.user.create({
      data: {
        name: 'Profile test platform admin',
        email: `e2e-profile-admin-${runId}@example.com`,
        role: 'SUPER_ADMIN',
        isConfirmed: true,
      },
    });
    userIds.push(admin.id);
    const platformSession = await cookie(admin);
    await request(app.getHttpServer())
      .get('/profile')
      .set('Cookie', platformSession)
      .expect(403);
    await request(app.getHttpServer())
      .put('/profile')
      .set('Cookie', platformSession)
      .send({ bio: 'Edited' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/profile/onboarding')
      .set('Cookie', platformSession)
      .send(complete)
      .expect(403);
  });
});
