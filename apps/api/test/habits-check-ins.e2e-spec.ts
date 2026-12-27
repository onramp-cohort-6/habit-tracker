import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import { createDefaultLifeAreas } from '@repo/db';
import { AppModule } from './../src/app.module';
import { setupApp } from './../src/app.setup';
import { PrismaService } from './../src/database/prisma.service';
import { SessionService } from './../src/auth/session.service';
import { SESSION_COOKIE_NAME } from './../src/auth/session.constants';
import { addDays, localDateFor } from './../src/dashboard';

// Needs Postgres and Redis: run `npm run services:init` first
describe('Habits, Check-ins, History & Member Dashboard (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];

  async function createSignedInMember(label: string) {
    const key = `${label}-${userIds.length}-${runId}`;
    const user = await prisma.user.create({
      data: {
        name: `Member ${label}`,
        email: `e2e-habits-${key}@example.com`,
        role: 'MEMBER',
        timezone: 'UTC',
        isConfirmed: true,
        onboardingCompleted: true,
      },
    });
    userIds.push(user.id);
    const org = await prisma.organization.create({
      data: {
        name: `Org ${label} ${runId}`,
        slug: `e2e-habits-${key}`,
        type: 'PERSONAL',
        status: 'ACTIVE',
        createdById: user.id,
      },
    });
    await prisma.user.update({
      where: { id: user.id },
      data: { organizationId: org.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId: org.id,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
    await createDefaultLifeAreas(prisma, org.id);
    const sessionId = await sessions.createSession(user.id);
    return {
      userId: user.id,
      organizationId: org.id,
      cookie: `${SESSION_COOKIE_NAME}=${sessionId}`,
    };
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

  it('requires authentication for life-areas, habits, check-ins, history, and dashboard', async () => {
    await http().get('/life-areas').expect(401);
    await http().get('/habits').expect(401);
    await http().get('/check-ins').expect(401);
    await http().get('/history?from=2026-12-01&to=2026-12-07').expect(401);
    await http().get('/dashboard/member').expect(401);
  });

  it('supports full lifecycle with tenant isolation and idempotent check-ins', async () => {
    const memberA = await createSignedInMember('a');
    const memberB = await createSignedInMember('b');

    const areasResA = await http()
      .get('/life-areas')
      .set('Cookie', memberA.cookie)
      .expect(200);
    const healthAreaA = (
      areasResA.body as { lifeAreas: Array<{ id: string; key: string }> }
    ).lifeAreas.find((area) => area.key === 'health')!;
    expect(healthAreaA).toBeDefined();

    const areasResB = await http()
      .get('/life-areas')
      .set('Cookie', memberB.cookie)
      .expect(200);
    const healthAreaB = (
      areasResB.body as { lifeAreas: Array<{ id: string; key: string }> }
    ).lifeAreas.find((area) => area.key === 'health')!;

    // Reject cross-org life area
    await http()
      .post('/habits')
      .set('Cookie', memberA.cookie)
      .send({
        lifeAreaId: healthAreaB.id,
        title: 'Cross-org attempt',
        frequencyType: 'DAILY',
      })
      .expect(400);

    // Create habit in member A's org
    const createRes = await http()
      .post('/habits')
      .set('Cookie', memberA.cookie)
      .send({
        lifeAreaId: healthAreaA.id,
        title: 'Morning Run',
        notes: '20 minutes',
        frequencyType: 'DAILY',
      })
      .expect(201);
    const habitId = (createRes.body as { id: string }).id;

    // Member B cannot update or archive Member A's habit
    await http()
      .put(`/habits/${habitId}`)
      .set('Cookie', memberB.cookie)
      .send({
        lifeAreaId: healthAreaB.id,
        title: 'Hijacked',
        frequencyType: 'DAILY',
      })
      .expect(404);
    await http()
      .patch(`/habits/${habitId}/archive`)
      .set('Cookie', memberB.cookie)
      .send({ isArchived: true })
      .expect(404);

    // Toggle same habit/date twice -> exactly 1 row in DB
    const today = localDateFor(new Date(), 'UTC');
    const tomorrow = addDays(today, 1);

    await http()
      .put(`/habits/${habitId}/check-ins/${tomorrow}`)
      .set('Cookie', memberA.cookie)
      .send({ status: 'COMPLETED' })
      .expect(400);

    await http()
      .put(`/habits/${habitId}/check-ins/${today}`)
      .set('Cookie', memberA.cookie)
      .send({ status: 'COMPLETED', note: 'First write' })
      .expect(200);

    await http()
      .put(`/habits/${habitId}/check-ins/${today}`)
      .set('Cookie', memberA.cookie)
      .send({ status: 'COMPLETED', note: 'Second write' })
      .expect(200);

    const rows = await prisma.habitCheckIn.findMany({
      where: { habitId },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.note).toBe('Second write');

    // Check-ins for today reflect completion
    const checkInsRes = await http()
      .get(`/check-ins?date=${today}`)
      .set('Cookie', memberA.cookie)
      .expect(200);
    expect(
      (checkInsRes.body as { totalCompleted: number }).totalCompleted,
    ).toBe(1);

    // History returns exact range
    const weekAgo = addDays(today, -6);
    const historyRes = await http()
      .get(`/history?from=${weekAgo}&to=${today}`)
      .set('Cookie', memberA.cookie)
      .expect(200);
    expect((historyRes.body as { days: unknown[] }).days).toHaveLength(7);

    // Member dashboard reflects completion
    const dashboardRes = await http()
      .get('/dashboard/member')
      .set('Cookie', memberA.cookie)
      .expect(200);
    expect(
      (
        dashboardRes.body as {
          todayProgress: { completed: number; scheduled: number };
        }
      ).todayProgress,
    ).toEqual({ completed: 1, scheduled: 1 });

    // Clearing check-in removes the row
    await http()
      .put(`/habits/${habitId}/check-ins/${today}`)
      .set('Cookie', memberA.cookie)
      .send({ status: null })
      .expect(200);
    expect(await prisma.habitCheckIn.findMany({ where: { habitId } })).toEqual(
      [],
    );

    // Archived habit rejects new check-ins
    await http()
      .patch(`/habits/${habitId}/archive`)
      .set('Cookie', memberA.cookie)
      .send({ isArchived: true })
      .expect(200);

    await http()
      .put(`/habits/${habitId}/check-ins/${today}`)
      .set('Cookie', memberA.cookie)
      .send({ status: 'COMPLETED' })
      .expect(400);
  });
});
