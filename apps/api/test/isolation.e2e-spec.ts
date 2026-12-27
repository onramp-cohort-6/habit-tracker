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
    await prisma.organizationMembership.create({
      data: {
        userId: owner.id,
        organizationId: org.id,
        role: 'ORG_ADMIN',
        status: 'ACTIVE',
      },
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

    it('coaches see raw rows only for assigned members with an active FULL_HABITS consent to them', async () => {
      await prisma.coachMemberAssignment.create({
        data: {
          organizationId: orgA.id,
          coachId: coachA.id,
          memberId: alice.member.id,
        },
      });
      const coachSees = () =>
        prisma.withTenantContext(coachA, (tx) =>
          tx.habit.findMany({ select: { id: true } }),
        );

      expect(await coachSees()).toEqual([]);

      const summary = await prisma.sharingConsent.create({
        data: {
          organizationId: orgA.id,
          userId: alice.member.id,
          coachId: coachA.id,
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
      await prisma.coachMemberAssignment.deleteMany({
        where: {
          organizationId: orgA.id,
          coachId: coachA.id,
          memberId: alice.member.id,
        },
      });
    });

    describe('life areas', () => {
      let aliceArea: string;
      let bellaArea: string;

      beforeAll(async () => {
        const privateArea = (organizationId: string, userId: string) =>
          prisma.lifeArea.create({
            data: {
              organizationId,
              userId,
              key: `private-${userId}`,
              name: 'Private area',
              colorHex: '#123456',
              sortOrder: 9,
            },
          });
        aliceArea = (await privateArea(orgA.id, alice.member.id)).id;
        bellaArea = (await privateArea(orgB.id, bella.member.id)).id;
      });

      const visibleTo = (viewer: User) =>
        prisma.withTenantContext(viewer, (tx) =>
          tx.lifeArea.findMany({
            select: { id: true, organizationId: true, userId: true },
          }),
        );

      it('shared areas are readable by the organization, private ones by their owner', async () => {
        const seenByAlice = await visibleTo(alice.member);
        expect(seenByAlice.filter((a) => a.userId === null)).toHaveLength(4);
        expect(seenByAlice.filter((a) => a.userId !== null)).toEqual([
          { id: aliceArea, organizationId: orgA.id, userId: alice.member.id },
        ]);

        for (const viewer of [amir.member, coachA, orgA.admin]) {
          const seen = await visibleTo(viewer);
          expect(seen).toHaveLength(4);
          expect(
            seen.every((a) => a.organizationId === orgA.id && !a.userId),
          ).toBe(true);
        }
        expect(await visibleTo(superAdmin)).toEqual([]);
      });

      it.each([
        ['another organization’s private area', () => bellaArea],
        ['another organization’s shared area', () => bella.habit.lifeAreaId],
        ['their own organization’s shared area', () => alice.habit.lifeAreaId],
      ])('a member cannot change or delete %s', async (_, target) => {
        const where = { id: target() };
        const counts = await prisma.withTenantContext(
          alice.member,
          async (tx) => [
            (
              await tx.lifeArea.updateMany({
                where,
                data: { name: 'Hijacked' },
              })
            ).count,
            (await tx.lifeArea.deleteMany({ where })).count,
          ],
        );
        expect(counts).toEqual([0, 0]);
        expect(
          await prisma.lifeArea.count({
            where: { ...where, name: 'Hijacked' },
          }),
        ).toBe(0);
      });

      it('nobody can add an area for another tenant, another member, or everyone', async () => {
        const targets = [
          { organizationId: orgB.id, userId: bella.member.id },
          { organizationId: orgA.id, userId: amir.member.id },
          { organizationId: orgA.id, userId: null },
        ];
        for (const [index, target] of targets.entries()) {
          await expect(
            prisma.withTenantContext(alice.member, (tx) =>
              tx.lifeArea.createMany({
                data: {
                  ...target,
                  key: `planted-${index}-${runId}`,
                  name: `Planted ${index}`,
                  colorHex: '#123456',
                  sortOrder: 9,
                },
              }),
            ),
          ).rejects.toThrow(/row-level security/);
        }
      });
    });

    describe('organization invites', () => {
      let inviteB: string;
      const invite = (organizationId: string, label: string) => ({
        organizationId,
        tokenHash: `e2e-isolation-${label}-${runId}`,
        targetRole: 'MEMBER' as const,
        expiresAt: new Date(Date.now() + 60_000),
      });

      beforeAll(async () => {
        await prisma.organizationInvite.create({ data: invite(orgA.id, 'a') });
        inviteB = (
          await prisma.organizationInvite.create({
            data: invite(orgB.id, 'b'),
          })
        ).id;
      });

      it('are visible to their own coaches and admins only', async () => {
        const seenBy = (viewer: User) =>
          prisma.withTenantContext(viewer, (tx) =>
            tx.organizationInvite.findMany({
              select: { organizationId: true },
            }),
          );
        expect(await seenBy(coachA)).toEqual([{ organizationId: orgA.id }]);
        expect(await seenBy(orgA.admin)).toEqual([{ organizationId: orgA.id }]);
        expect(await seenBy(alice.member)).toEqual([]);
        expect(await seenBy(superAdmin)).toEqual([]);
      });

      it('cannot be changed, deleted or created in another organization', async () => {
        const where = { id: inviteB };
        const counts = await prisma.withTenantContext(
          orgA.admin,
          async (tx) => [
            (
              await tx.organizationInvite.updateMany({
                where,
                data: { acceptedAt: new Date() },
              })
            ).count,
            (await tx.organizationInvite.deleteMany({ where })).count,
          ],
        );
        expect(counts).toEqual([0, 0]);

        await expect(
          prisma.withTenantContext(orgA.admin, (tx) =>
            tx.organizationInvite.createMany({
              data: invite(orgB.id, 'planted'),
            }),
          ),
        ).rejects.toThrow(/row-level security/);
        // A member of the right organization cannot create one either
        await expect(
          prisma.withTenantContext(alice.member, (tx) =>
            tx.organizationInvite.createMany({
              data: invite(orgA.id, 'planted'),
            }),
          ),
        ).rejects.toThrow(/row-level security/);
      });
    });

    describe('organization dashboard functions', () => {
      const readAs = (viewer: User) =>
        prisma.withTenantContext(viewer, async (tx) => ({
          members: await tx.$queryRaw<
            { userId: string; name: string | null }[]
          >`SELECT * FROM organization_dashboard_members()`,
          habits: await tx.$queryRaw<
            { userId: string }[]
          >`SELECT * FROM organization_dashboard_habits()`,
          checkIns: await tx.$queryRaw<
            { userId: string }[]
          >`SELECT * FROM organization_dashboard_check_ins(${today}::date, ${today}::date)`,
        }));

      it('give a coach only their assigned members, without private fields', async () => {
        await prisma.coachMemberAssignment.createMany({
          data: [
            {
              organizationId: orgA.id,
              coachId: coachA.id,
              memberId: alice.member.id,
            },
            {
              organizationId: orgA.id,
              coachId: coachA.id,
              memberId: amir.member.id,
            },
          ],
        });
        const consent = await prisma.sharingConsent.create({
          data: {
            organizationId: orgA.id,
            userId: alice.member.id,
            coachId: coachA.id,
            scope: 'SUMMARY_ONLY',
            grantedAt: new Date(),
          },
        });
        const data = await readAs(coachA);
        await prisma.sharingConsent.delete({ where: { id: consent.id } });
        await prisma.coachMemberAssignment.deleteMany({
          where: { organizationId: orgA.id, coachId: coachA.id },
        });

        const members = [alice.member.id, amir.member.id].sort();
        for (const rows of [data.members, data.habits, data.checkIns]) {
          expect(rows.map((row) => row.userId).sort()).toEqual(members);
        }
        const nameOf = (id: string) =>
          data.members.find((m) => m.userId === id)?.name;
        expect(nameOf(alice.member.id)).toBe('Alice');
        expect(nameOf(amir.member.id)).toBeNull();

        const raw = JSON.stringify(data);
        for (const leak of ['habit"', 'private note', '@example.com', 'Amir']) {
          expect(raw).not.toContain(leak);
        }
      });

      it('give members, super admins and background jobs nothing', async () => {
        const empty = { members: [], habits: [], checkIns: [] };
        expect(await readAs(alice.member)).toEqual(empty);
        expect(await readAs(superAdmin)).toEqual(empty);
        // A platform account's role is not enough either
        expect(await readAs({ ...coachA, organizationId: null })).toEqual(
          empty,
        );
      });
    });

    it('every table with an organizationId has RLS enabled, except User', async () => {
      const unprotected = await prisma.$queryRaw<{ table: string }[]>`
        SELECT c.relname AS "table"
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE n.nspname = 'public' AND c.relkind = 'r'
          AND a.attname = 'organizationId' AND NOT c.relrowsecurity`;
      expect(unprotected).toEqual([{ table: 'User' }]);
    });

    it('a SUPER_ADMIN (no organization) sees no habits at all', async () => {
      const rows = await prisma.withTenantContext(superAdmin, (tx) =>
        tx.habit.findMany({ select: { id: true } }),
      );
      expect(rows).toEqual([]);
    });
  });
});
