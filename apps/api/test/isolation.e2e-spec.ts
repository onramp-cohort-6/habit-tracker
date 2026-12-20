import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import { createDefaultLifeAreas, type User, type UserRole } from '@repo/db';
import { AppModule } from './../src/app.module';
import { setupApp } from './../src/app.setup';
import { PrismaService } from './../src/database/prisma.service';
import { SessionService } from './../src/auth/session.service';
import { SESSION_COOKIE_NAME } from './../src/auth/session.constants';
import { localDateFor } from './../src/dashboard';

// Tenant isolation (OHT-15): the API layer (404 / 403) and Postgres RLS.
// Needs Postgres and Redis: run `npm run services:init` first
describe('Tenant isolation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];
  const orgIds: string[] = [];
  let userCount = 0;
  const today = localDateFor(new Date(), 'UTC');

  async function organization(label: string) {
    const owner = await user(null, 'ORG_ADMIN', `${label} Admin`);
    const org = await prisma.organization.create({
      data: {
        name: `${label} ${runId}`,
        slug: `e2e-isolation-${label}-${runId}`,
        type: 'ORGANIZATION',
        status: 'ACTIVE',
        createdById: owner.id,
      },
    });
    orgIds.push(org.id);
    const admin = await prisma.user.update({
      where: { id: owner.id },
      data: { organizationId: org.id },
    });
    await createDefaultLifeAreas(prisma, org.id);
    return { id: org.id, admin };
  }

  async function user(
    organizationId: string | null,
    role: UserRole,
    name: string,
  ) {
    const created = await prisma.user.create({
      data: {
        name,
        email: `e2e-isolation-${userCount++}-${runId}@example.com`,
        role,
        isConfirmed: true,
        timezone: 'UTC',
        organizationId,
      },
    });
    userIds.push(created.id);
    return created;
  }

  /** A MEMBER with one DAILY habit, checked in today. */
  async function memberWithHabit(organizationId: string, name: string) {
    const member = await user(organizationId, 'MEMBER', name);
    const area = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId, userId: null, key: 'health' },
    });
    const habit = await prisma.habit.create({
      data: {
        organizationId,
        userId: member.id,
        lifeAreaId: area.id,
        title: `${name} habit`,
        frequencyType: 'DAILY',
      },
    });
    await prisma.habitCheckIn.create({
      data: {
        organizationId,
        userId: member.id,
        habitId: habit.id,
        checkInDate: new Date(`${today}T00:00:00Z`),
        status: 'COMPLETED',
        note: `${name} private note`,
      },
    });
    return { member, habit, cookie: await signIn(member.id) };
  }

  async function signIn(userId: string) {
    const sessionId = await sessions.createSession(userId);
    return `${SESSION_COOKIE_NAME}=${sessionId}`;
  }

  const http = () => request(app.getHttpServer());

  let orgA: Awaited<ReturnType<typeof organization>>;
  let orgB: Awaited<ReturnType<typeof organization>>;
  let alice: Awaited<ReturnType<typeof memberWithHabit>>;
  let amir: Awaited<ReturnType<typeof memberWithHabit>>;
  let bella: Awaited<ReturnType<typeof memberWithHabit>>;
  let coachA: User;
  let superAdmin: User;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);

    orgA = await organization('a');
    orgB = await organization('b');
    alice = await memberWithHabit(orgA.id, 'Alice');
    amir = await memberWithHabit(orgA.id, 'Amir');
    bella = await memberWithHabit(orgB.id, 'Bella');
    coachA = await user(orgA.id, 'COACH', 'Coach A');
    superAdmin = await user(null, 'SUPER_ADMIN', 'Platform Admin');
  });

  afterAll(async () => {
    await Promise.all(userIds.map((id) => sessions.deleteAllUserSessions(id)));
    // Users first: they reference their organization
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await app.close();
  });

  describe('API: another tenant’s habits and check-ins are not found', () => {
    const habitBody = (lifeAreaId: string) => ({
      lifeAreaId,
      title: 'Hijacked',
      frequencyType: 'DAILY',
    });

    it('never lists another member’s habits', async () => {
      const res = await http().get('/habits').set('Cookie', alice.cookie);
      expect(res.status).toBe(200);
      const ids = (res.body as { habits: { id: string }[] }).habits.map(
        (h) => h.id,
      );
      expect(ids).toEqual([alice.habit.id]);
    });

    it.each([
      ['another organization', () => bella.habit],
      ['another member of the same organization', () => amir.habit],
    ])(
      'cannot update, archive or check in a habit of %s (404)',
      async (_, target) => {
        const habit = target();
        await http()
          .put(`/habits/${habit.id}`)
          .set('Cookie', alice.cookie)
          .send(habitBody(habit.lifeAreaId))
          .expect(404);
        await http()
          .patch(`/habits/${habit.id}/archive`)
          .set('Cookie', alice.cookie)
          .send({ isArchived: true })
          .expect(404);
        await http()
          .put(`/habits/${habit.id}/check-ins/${today}`)
          .set('Cookie', alice.cookie)
          .send({ status: null })
          .expect(404);

        // Nothing changed underneath
        const after = await prisma.habit.findUniqueOrThrow({
          where: { id: habit.id },
        });
        expect(after.title).toBe(habit.title);
        expect(after.isArchived).toBe(false);
        expect(
          await prisma.habitCheckIn.count({ where: { habitId: habit.id } }),
        ).toBe(1);
      },
    );
  });

  describe('API: coaches and admins never reach raw member endpoints', () => {
    const rawEndpoints = () =>
      [
        ['GET', '/habits'],
        ['POST', '/habits'],
        ['PUT', `/habits/${alice.habit.id}`],
        ['PATCH', `/habits/${alice.habit.id}/archive`],
        ['GET', '/check-ins'],
        ['PUT', `/habits/${alice.habit.id}/check-ins/${today}`],
        ['GET', `/history?from=${today}&to=${today}`],
        ['GET', '/dashboard/member'],
      ] as const;

    it.each([
      ['COACH', () => coachA],
      ['ORG_ADMIN', () => orgA.admin],
      ['SUPER_ADMIN', () => superAdmin],
    ])('%s gets 403 on every raw endpoint', async (_, caller) => {
      const cookie = await signIn(caller().id);
      for (const [method, path] of rawEndpoints()) {
        const req =
          method === 'GET'
            ? http().get(path)
            : method === 'POST'
              ? http().post(path)
              : method === 'PUT'
                ? http().put(path)
                : http().patch(path);
        const res = await req.set('Cookie', cookie).send({});
        expect({ method, path, status: res.status }).toEqual({
          method,
          path,
          status: 403,
        });
      }
    });
  });

  describe('Postgres RLS: queries that forget organizationId are still isolated', () => {
    it('a member only ever sees their own rows', async () => {
      const seen = await prisma.withTenantContext(alice.member, async (tx) => ({
        habits: await tx.habit.findMany({ select: { id: true } }),
        checkIns: await tx.habitCheckIn.findMany({ select: { userId: true } }),
        bellaHabit: await tx.habit.findFirst({
          where: { id: bella.habit.id },
        }),
      }));

      expect(seen.habits).toEqual([{ id: alice.habit.id }]);
      expect(seen.checkIns).toEqual([{ userId: alice.member.id }]);
      expect(seen.bellaHabit).toBeNull();
    });

    it('a member cannot modify another tenant’s rows', async () => {
      const result = await prisma.withTenantContext(alice.member, (tx) =>
        tx.habit.updateMany({
          where: { id: bella.habit.id },
          data: { title: 'Hijacked' },
        }),
      );
      expect(result.count).toBe(0);

      // Writing a row into another organization violates the policy
      await expect(
        prisma.withTenantContext(alice.member, (tx) =>
          tx.habitCheckIn.create({
            data: {
              organizationId: orgB.id,
              userId: bella.member.id,
              habitId: bella.habit.id,
              checkInDate: new Date('2020-01-01T00:00:00Z'),
              status: 'COMPLETED',
            },
          }),
        ),
      ).rejects.toThrow();
    });

    it('coaches see raw rows only with an active FULL_HABITS consent', async () => {
      const coachSees = () =>
        prisma.withTenantContext(coachA, (tx) =>
          tx.habit.findMany({ select: { id: true } }),
        );

      expect(await coachSees()).toEqual([]);

      const summary = await prisma.sharingConsent.create({
        data: {
          organizationId: orgA.id,
          userId: alice.member.id,
          scope: 'SUMMARY_ONLY',
          grantedAt: new Date(),
        },
      });
      expect(await coachSees()).toEqual([]);

      await prisma.sharingConsent.update({
        where: { id: summary.id },
        data: { scope: 'FULL_HABITS' },
      });
      expect(await coachSees()).toEqual([{ id: alice.habit.id }]);

      await prisma.sharingConsent.update({
        where: { id: summary.id },
        data: { revokedAt: new Date() },
      });
      expect(await coachSees()).toEqual([]);
    });

    it('a SUPER_ADMIN (no organization) sees no habits at all', async () => {
      const rows = await prisma.withTenantContext(superAdmin, (tx) =>
        tx.habit.findMany({ select: { id: true } }),
      );
      expect(rows).toEqual([]);
    });
  });
});
