import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import { createDefaultLifeAreas, type UserRole } from '@repo/db';
import type {
  HabitListResponse,
  HabitResponse,
  HistoryResponse,
  LifeAreaListResponse,
  LifeAreaResponse,
  MemberDashboardResponse,
} from '@repo/contracts';
import { AppModule } from './../src/app.module';
import { setupApp } from './../src/app.setup';
import { PrismaService } from './../src/database/prisma.service';
import { SessionService } from './../src/auth/session.service';
import { SESSION_COOKIE_NAME } from './../src/auth/session.constants';
import { localDateFor } from './../src/dashboard';

// Private life areas (OHT-37). Needs Postgres and Redis: run `npm run services:init` first
describe('Life areas (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];
  let organizationId: string;
  // Two members and a coach of one organization: the hardest case for privacy
  let alice: string;
  let amir: string;
  let coach: string;
  const today = localDateFor(new Date(), 'UTC');

  async function signedIn(role: UserRole, label: string) {
    const user = await prisma.user.create({
      data: {
        name: label,
        email: `e2e-areas-${label}-${runId}@example.com`,
        role,
        timezone: 'UTC',
        isConfirmed: true,
        onboardingCompleted: true,
        organizationId,
      },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId,
        role,
        status: 'ACTIVE',
      },
    });
    userIds.push(user.id);
    return `${SESSION_COOKIE_NAME}=${await sessions.createSession(user.id)}`;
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

    const owner = await prisma.user.create({
      data: {
        name: 'Owner',
        email: `e2e-areas-owner-${runId}@example.com`,
        role: 'ORG_ADMIN',
        isConfirmed: true,
      },
    });
    const organization = await prisma.organization.create({
      data: {
        name: `Areas ${runId}`,
        slug: `e2e-areas-${runId}`,
        type: 'ORGANIZATION',
        status: 'ACTIVE',
        createdById: owner.id,
      },
    });
    organizationId = organization.id;
    await prisma.organizationMembership.create({
      data: {
        userId: owner.id,
        organizationId,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
      },
    });
    userIds.push(owner.id);
    await createDefaultLifeAreas(prisma, organizationId);
    alice = await signedIn('MEMBER', 'alice');
    amir = await signedIn('MEMBER', 'amir');
    coach = await signedIn('COACH', 'coach');
  }, 30_000);

  afterAll(async () => {
    await Promise.all(userIds.map((id) => sessions.deleteAllUserSessions(id)));
    // Members first: the owner created the organization
    await prisma.user.deleteMany({ where: { id: { in: userIds.slice(1) } } });
    await prisma.user.deleteMany({ where: { id: userIds[0] } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const create = (cookie: string, name: string) =>
    http()
      .post('/life-areas')
      .set('Cookie', cookie)
      .send({ name, colorHex: '#DB2777' });
  const archive = (cookie: string, id: string, isArchived = true) =>
    http()
      .patch(`/life-areas/${id}/archive`)
      .set('Cookie', cookie)
      .send({ isArchived });
  const namesFor = async (cookie: string, query = '') => {
    const res = await http()
      .get(`/life-areas${query}`)
      .set('Cookie', cookie)
      .expect(200);
    return (res.body as LifeAreaListResponse).lifeAreas.map((a) => a.name);
  };

  it('needs a signed-in member and a valid body', async () => {
    await http().post('/life-areas').send({}).expect(401);
    await create(coach, 'Coach area').expect(403);
    await create(alice, '   ').expect(400);
    await http()
      .post('/life-areas')
      .set('Cookie', alice)
      .send({ name: 'Music', colorHex: 'red' })
      .expect(400);
  });

  it('shows a private area to its owner only', async () => {
    const res = await create(alice, 'Garden').expect(201);
    const area = res.body as LifeAreaResponse;

    expect(await namesFor(alice)).toEqual([
      'Career',
      'Health',
      'Social',
      'Learning',
      'Garden',
    ]);
    expect(await namesFor(amir)).not.toContain('Garden');
    expect(await namesFor(coach)).not.toContain('Garden');

    // Another member can neither archive it nor put a habit in it
    await archive(amir, area.id).expect(404);
    await archive(coach, area.id).expect(403);
    await http()
      .post('/habits')
      .set('Cookie', amir)
      .send({ lifeAreaId: area.id, title: 'Sneaky', frequencyType: 'DAILY' })
      .expect(400);
    expect(await namesFor(alice)).toContain('Garden');
  });

  it('explains duplicate names, and only for the same member', async () => {
    await create(alice, 'Music').expect(201);
    const again = await create(alice, ' music ').expect(409);
    expect((again.body as { message: string }).message).toBe(
      'You already have a life area called "Music"',
    );
    await create(alice, 'Health').expect(409);
    await create(amir, 'Music').expect(201);
  });

  it('creates one area when the same request arrives twice at once', async () => {
    const results = await Promise.all([
      create(alice, 'Twice'),
      create(alice, 'Twice'),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('never archives a shared area', async () => {
    const shared = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId, key: 'health' },
    });
    await archive(alice, shared.id).expect(403);
    expect(await namesFor(amir)).toContain('Health');
  });

  it('keeps habits and history of an archived area, but takes no new habits', async () => {
    const area = (await create(alice, 'Cooking').expect(201))
      .body as LifeAreaResponse;
    const body = {
      lifeAreaId: area.id,
      title: 'Cook at home',
      frequencyType: 'DAILY',
    };
    const habit = (
      await http().post('/habits').set('Cookie', alice).send(body).expect(201)
    ).body as HabitResponse;
    await http()
      .put(`/habits/${habit.id}/check-ins/${today}`)
      .set('Cookie', alice)
      .send({ status: 'COMPLETED' })
      .expect(200);

    await archive(alice, area.id).expect(200);
    expect(await namesFor(alice)).not.toContain('Cooking');
    expect(await namesFor(alice, '?archived=true')).toEqual(['Cooking']);
    expect(await namesFor(amir, '?archived=true')).toEqual([]);

    const get = async <T>(path: string) =>
      (await http().get(path).set('Cookie', alice).expect(200)).body as T;
    const { habits } = await get<HabitListResponse>('/habits');
    expect(habits).toEqual([
      expect.objectContaining({
        id: habit.id,
        currentStreak: 1,
        lifeArea: expect.objectContaining({ name: 'Cooking' }) as unknown,
      }),
    ]);
    const history = await get<HistoryResponse>(
      `/history?from=${today}&to=${today}`,
    );
    expect(history.days).toEqual([
      expect.objectContaining({ completedCount: 1, scheduledCount: 1 }),
    ]);
    const dashboard = await get<MemberDashboardResponse>('/dashboard/member');
    expect(dashboard.lifeAreaCompletions).toContainEqual(
      expect.objectContaining({ name: 'Cooking', completionPercent: 14 }),
    );

    // Editing it in place works; adding another habit there does not
    await http()
      .put(`/habits/${habit.id}`)
      .set('Cookie', alice)
      .send({ ...body, title: 'Cook dinner' })
      .expect(200);
    await http().post('/habits').set('Cookie', alice).send(body).expect(400);

    const taken = await create(alice, 'Cooking').expect(409);
    expect((taken.body as { message: string }).message).toContain(
      'Restore it instead',
    );
    await archive(alice, area.id, false).expect(200);
    await http().post('/habits').set('Cookie', alice).send(body).expect(201);
  });

  it('accepts an easier version of a habit in an archived area', async () => {
    const area = (await create(amir, 'Chess').expect(201))
      .body as LifeAreaResponse;
    const habit = (
      await http()
        .post('/habits')
        .set('Cookie', amir)
        .send({
          lifeAreaId: area.id,
          title: 'Play daily',
          frequencyType: 'DAILY',
        })
        .expect(201)
    ).body as HabitResponse;
    const adjustment = await prisma.aiHabitAdjustment.create({
      data: {
        organizationId,
        userId: area.userId!,
        habitId: habit.id,
        suggestedTitle: 'Play on weekdays',
        suggestedFrequencyType: 'WEEKDAYS',
        rationale: 'Easier to keep up.',
        missCountWindow: 3,
      },
    });
    await archive(amir, area.id).expect(200);

    await http()
      .post(`/ai/adjustments/${adjustment.id}/accept`)
      .set('Cookie', amir)
      .expect((res) => expect([200, 201]).toContain(res.status));
    const { habits } = (
      await http().get('/habits').set('Cookie', amir).expect(200)
    ).body as HabitListResponse;
    expect(habits.map((h) => [h.title, h.lifeArea?.name])).toEqual([
      ['Play on weekdays', 'Chess'],
    ]);
  });
});
