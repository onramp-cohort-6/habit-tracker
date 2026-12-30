import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import {
  createDefaultLifeAreas,
  type Prisma,
  type User,
  type UserRole,
} from '@repo/db';
import {
  organizationVoucherListResponseSchema,
  organizationVoucherRequestListResponseSchema,
  organizationVoucherResponseSchema,
  rewardsResponseSchema,
  voucherRequestResponseSchema,
  type VoucherCreateInput,
} from '@repo/contracts';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { SESSION_COOKIE_NAME } from '../src/auth/session.constants';
import { SessionService } from '../src/auth/session.service';
import { addDays, localDateFor } from '../src/dashboard';
import { PrismaService } from '../src/database/prisma.service';
import { NotifierService } from '../src/notifications/notifier.service';

jest.setTimeout(30_000);

// Needs Postgres and Redis: run `npm run services:init` first
describe('Points and vouchers (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let notify: jest.SpyInstance;
  const runId = randomBytes(4).toString('hex');
  const userIds: string[] = [];
  const orgIds: string[] = [];
  const today = localDateFor(new Date(), 'UTC');
  const dbDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

  async function person(
    name: string,
    organizationId: string | null,
    role: UserRole,
  ) {
    const user = await prisma.user.create({
      data: {
        name,
        email: `e2e-rewards-${randomBytes(6).toString('hex')}@example.com`,
        isConfirmed: true,
        organizationId,
        role,
      },
    });
    userIds.push(user.id);
    if (organizationId) {
      await prisma.organizationMembership.create({
        data: { userId: user.id, organizationId, role },
      });
    }
    return user;
  }

  async function company(label: string) {
    const admin = await person(`${label} Admin`, null, 'ORG_ADMIN');
    const org = await prisma.organization.create({
      data: {
        name: `${label} ${runId}`,
        slug: `e2e-rewards-${label}-${runId}`,
        status: 'ACTIVE',
        createdById: admin.id,
      },
    });
    orgIds.push(org.id);
    await prisma.organizationMembership.create({
      data: { userId: admin.id, organizationId: org.id, role: 'ORG_ADMIN' },
    });
    await createDefaultLifeAreas(prisma, org.id);
    const coach = await person(`${label} Coach`, org.id, 'COACH');
    const adminCookie = await signIn(admin.id, org.id);
    return { id: org.id, admin, coach, adminCookie };
  }
  type Company = Awaited<ReturnType<typeof company>>;

  const signIn = async (userId: string, organizationId: string) =>
    `${SESSION_COOKIE_NAME}=${await sessions.createSession(userId, organizationId)}`;

  /** Every test gets its own member, so no points carry over. */
  async function member(org: Company, points = 0) {
    const user = await person(`Member ${userIds.length}`, org.id, 'MEMBER');
    if (points !== 0) await give(org, user, { amount: points });
    return { user, cookie: await signIn(user.id, org.id) };
  }
  const give = (
    org: Company,
    user: User,
    line: Partial<Prisma.PointEntryUncheckedCreateInput>,
  ) =>
    prisma.pointEntry.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        amount: 5,
        reason: 'HABIT',
        date: dbDate(addDays(today, -30)),
        ...line,
      },
    });

  async function habit(
    org: Company,
    user: User,
    data: Partial<Prisma.HabitUncheckedCreateInput> = {},
  ) {
    const lifeArea = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId: org.id },
    });
    return prisma.habit.create({
      data: {
        organizationId: org.id,
        userId: user.id,
        lifeAreaId: lifeArea.id,
        coachId: org.coach.id,
        title: 'Read',
        ...data,
      },
    });
  }

  const api = (
    method: 'get' | 'post' | 'put' | 'patch',
    path: string,
    cookie: string,
    body?: object,
  ) => {
    const call = request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookie);
    return body ? call.send(body) : call;
  };
  const tick = (
    cookie: string,
    habitId: string,
    day = today,
    status: string | null = 'COMPLETED',
  ) =>
    api('put', `/habits/${habitId}/check-ins/${day}`, cookie, {
      status,
    }).expect(200);
  const rewardsOf = async (cookie: string) =>
    rewardsResponseSchema.parse(
      (await api('get', '/rewards', cookie).expect(200)).body,
    ).companies[0]!;
  const balanceOf = async (cookie: string) => (await rewardsOf(cookie)).balance;

  const voucherBody = (
    overrides: Partial<VoucherCreateInput> = {},
  ): VoucherCreateInput => ({
    title: 'Book voucher',
    description: 'Any book',
    icon: 'BOOK',
    points: 100,
    stock: 5,
    opensOn: today,
    closesOn: null,
    validDays: 30,
    ...overrides,
  });
  const offer = async (
    org: Company,
    overrides: Partial<VoucherCreateInput> = {},
  ) =>
    organizationVoucherResponseSchema.parse(
      (
        await api(
          'post',
          '/organization/vouchers',
          org.adminCookie,
          voucherBody(overrides),
        ).expect(201)
      ).body,
    );
  const ask = (cookie: string, voucherId: string) =>
    api('post', `/rewards/vouchers/${voucherId}/request`, cookie);
  const asked = async (cookie: string, voucherId: string) =>
    voucherRequestResponseSchema.parse(
      (await ask(cookie, voucherId).expect(201)).body,
    );
  const answer = (
    org: Company,
    requestId: string,
    decision: 'approve' | 'decline',
  ) =>
    api(
      'post',
      `/organization/voucher-requests/${requestId}/${decision}`,
      org.adminCookie,
    );

  let acme: Company;
  let other: Company;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    notify = jest.spyOn(app.get(NotifierService), 'notify').mockResolvedValue();
    acme = await company('acme');
    other = await company('other');
  });

  beforeEach(() => notify.mockClear());

  afterAll(async () => {
    await Promise.all(userIds.map((id) => sessions.deleteAllUserSessions(id)));
    await prisma.organizationMembership.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  describe('earning', () => {
    it('gives 5 for a company habit once a day, and takes them back', async () => {
      const { user, cookie } = await member(acme);
      const { id } = await habit(acme, user);

      await tick(cookie, id);
      await tick(cookie, id);
      expect(await balanceOf(cookie)).toBe(5);

      await tick(cookie, id, today, null);
      expect(await balanceOf(cookie)).toBe(0);
      const lines = await prisma.pointEntry.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(lines.map((line) => line.amount)).toEqual([5, -5]);
    });

    it('gives nothing for a personal habit or a skipped day', async () => {
      const { user, cookie } = await member(acme);
      await tick(cookie, (await habit(acme, user, { coachId: null })).id);
      await tick(cookie, (await habit(acme, user)).id, today, 'SKIPPED');
      expect(await balanceOf(cookie)).toBe(0);
    });

    it('earns for today and yesterday only, but an old untick still costs', async () => {
      const { user, cookie } = await member(acme);
      const { id } = await habit(acme, user);
      await tick(cookie, id, addDays(today, -1));
      expect(await balanceOf(cookie)).toBe(5);
      await tick(cookie, id, addDays(today, -2));
      expect(await balanceOf(cookie)).toBe(5);

      const old = addDays(today, -5);
      await tick(cookie, id, old);
      await give(acme, user, { habitId: id, date: dbDate(old) });
      expect(await balanceOf(cookie)).toBe(10);
      await tick(cookie, id, old, null);
      expect(await balanceOf(cookie)).toBe(5);
    });

    it('counts one check-in once when it is sent many times at once', async () => {
      const { user, cookie } = await member(acme);
      const { id } = await habit(acme, user);
      await Promise.all(Array.from({ length: 5 }, () => tick(cookie, id)));
      expect(await balanceOf(cookie)).toBe(5);
    });

    it('does not pay the same day twice when an easier version takes over', async () => {
      const { user, cookie } = await member(acme);
      const before = await habit(acme, user);
      await tick(cookie, before.id);
      await prisma.habit.update({
        where: { id: before.id },
        data: { isArchived: true },
      });
      const easier = await habit(acme, user, { parentHabitId: before.id });
      await tick(cookie, easier.id);
      expect(await balanceOf(cookie)).toBe(5);
    });

    it('adds 25 when the week is full, and takes them back with the tick', async () => {
      const { user, cookie } = await member(acme);
      const weekly = {
        frequencyType: 'X_PER_WEEK' as const,
        frequencyConfig: { target: 1 },
        createdAt: dbDate(addDays(today, -20)),
      };
      const first = await habit(acme, user, weekly);
      const second = await habit(acme, user, weekly);
      await tick(cookie, first.id);
      expect(await balanceOf(cookie)).toBe(5);
      await tick(cookie, second.id);
      expect(await balanceOf(cookie)).toBe(35);
      await tick(cookie, second.id, today, null);
      expect(await balanceOf(cookie)).toBe(5);
    });

    it('adds 15 for coming back, at most once in 14 days', async () => {
      const { user, cookie } = await member(acme);
      const { id } = await habit(acme, user);
      await tick(cookie, id, addDays(today, -6));
      await tick(cookie, id);
      expect(await balanceOf(cookie)).toBe(20);
      await tick(cookie, id, today, null);
      expect(await balanceOf(cookie)).toBe(0);

      const lately = await member(acme);
      const theirs = await habit(acme, lately.user);
      await give(acme, lately.user, {
        reason: 'COMEBACK',
        amount: 15,
        date: dbDate(addDays(today, -10)),
      });
      await tick(lately.cookie, theirs.id, addDays(today, -6));
      await tick(lately.cookie, theirs.id);
      expect(await balanceOf(lately.cookie)).toBe(20);
    });
  });

  describe('the list of a company', () => {
    it('belongs to that company alone', async () => {
      const mine = await offer(acme, { title: 'Acme only' });
      const { vouchers } = organizationVoucherListResponseSchema.parse(
        (
          await api('get', '/organization/vouchers', other.adminCookie).expect(
            200,
          )
        ).body,
      );
      expect(vouchers).toEqual([]);
      await api(
        'patch',
        `/organization/vouchers/${mine.id}`,
        other.adminCookie,
        { points: 1 },
      ).expect(404);

      const stranger = await member(other, 1000);
      expect((await rewardsOf(stranger.cookie)).vouchers).toEqual([]);
      await ask(stranger.cookie, mine.id).expect(404);
    });

    it('is for admins to change and for members to ask from', async () => {
      const { cookie } = await member(acme);
      const coachCookie = await signIn(acme.coach.id, acme.id);
      for (const someone of [cookie, coachCookie]) {
        await api('get', '/organization/vouchers', someone).expect(403);
        await api('get', '/organization/voucher-requests', someone).expect(403);
      }
      await api('get', '/rewards', acme.adminCookie).expect(403);
    });

    it('refuses a last day before the first day', async () => {
      const closesOn = addDays(today, -1);
      await api(
        'post',
        '/organization/vouchers',
        acme.adminCookie,
        voucherBody({ closesOn }),
      ).expect(400);
      const { id } = await offer(acme);
      await api('patch', `/organization/vouchers/${id}`, acme.adminCookie, {
        closesOn,
      }).expect(400);
    });

    it('can be turned off with one switch', async () => {
      const org = await company('switch');
      const { cookie } = await member(org, 500);
      const { id } = await offer(org);
      const turn = (isOn: boolean) =>
        api('put', '/organization/voucher-settings', org.adminCookie, {
          isOn,
        }).expect(200);

      await turn(false);
      expect(await rewardsOf(cookie)).toMatchObject({
        isOn: false,
        vouchers: [],
        balance: 500,
      });
      await ask(cookie, id).expect(404);
      await turn(true);
      await ask(cookie, id).expect(201);
    });
  });

  describe('trading', () => {
    it('follows the dates and the points of each reward', async () => {
      const org = await company('dates');
      const { cookie } = await member(org, 150);
      const soon = await offer(org, { opensOn: addDays(today, 1) });
      const closed = await offer(org, {
        opensOn: addDays(today, -9),
        closesOn: addDays(today, -1),
      });
      const lastDay = await offer(org, { closesOn: today });
      const expensive = await offer(org, { points: 151 });

      const states = new Map(
        (await rewardsOf(cookie)).vouchers.map((v) => [v.id, v.state]),
      );
      expect(states.get(soon.id)).toBe('SOON');
      expect(states.get(closed.id)).toBe('CLOSED');
      expect(states.get(lastDay.id)).toBe('OPEN');

      await ask(cookie, soon.id).expect(409);
      await ask(cookie, closed.id).expect(409);
      await ask(cookie, expensive.id).expect(409);
      await ask(cookie, lastDay.id).expect(201);
      expect(await balanceOf(cookie)).toBe(50);
    });

    it('gives a code after approval, and ignores later changes of the reward', async () => {
      const { user, cookie } = await member(acme, 100);
      const voucher = await offer(acme, { stock: 2 });
      const { id } = await asked(cookie, voucher.id);
      await api(
        'patch',
        `/organization/vouchers/${voucher.id}`,
        acme.adminCookie,
        {
          points: 900,
          validDays: 1,
          closesOn: today,
          isOffered: false,
        },
      ).expect(200);

      const { requests } = organizationVoucherRequestListResponseSchema.parse(
        (
          await api(
            'get',
            '/organization/voucher-requests?status=PENDING',
            acme.adminCookie,
          ).expect(200)
        ).body,
      );
      const seen = requests.find((row) => row.id === id)!;
      expect(seen.memberName).toBe(user.name);

      const approved = await answer(acme, id, 'approve').expect(200);
      expect(approved.body).not.toHaveProperty('points');
      const mine = (await rewardsOf(cookie)).requests[0]!;
      expect(mine).toMatchObject({
        status: 'APPROVED',
        points: 100,
        expiresOn: addDays(today, 30),
      });
      expect(mine.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(await balanceOf(cookie)).toBe(0);
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'VOUCHER', userId: user.id }),
      );
      await answer(acme, id, 'decline').expect(409);
    });

    it("hands out the company's own codes, each once, and says when they run out", async () => {
      const voucher = await offer(acme, { codes: ['GYM-1', 'GYM-2'] });
      expect(voucher.codesLeft).toBe(2);
      const requests: { cookie: string; id: string }[] = [];
      for (let i = 0; i < 3; i++) {
        const { cookie } = await member(acme, 100);
        requests.push({ cookie, id: (await asked(cookie, voucher.id)).id });
      }
      await Promise.all(
        requests
          .slice(0, 2)
          .map(({ id }) => answer(acme, id, 'approve').expect(200)),
      );
      const codes = await Promise.all(
        requests
          .slice(0, 2)
          .map(
            async ({ cookie }) => (await rewardsOf(cookie)).requests[0]!.code,
          ),
      );
      expect(codes.sort()).toEqual(['GYM-1', 'GYM-2']);

      const last = requests[2]!;
      await answer(acme, last.id, 'approve').expect(409);
      const addCodes = (code: string) =>
        api('patch', `/organization/vouchers/${voucher.id}`, acme.adminCookie, {
          addCodes: [code],
        });
      await addCodes('GYM-1').expect(409);
      await addCodes('GYM-3').expect(200);
      await answer(acme, last.id, 'approve').expect(200);
      expect((await rewardsOf(last.cookie)).requests[0]!.code).toBe('GYM-3');
    });

    it('gives the points and the voucher back when the company declines', async () => {
      const { cookie } = await member(acme, 120);
      const voucher = await offer(acme, { stock: 1 });
      const { id } = await asked(cookie, voucher.id);
      expect(await balanceOf(cookie)).toBe(20);

      const answers = await Promise.all([
        answer(acme, id, 'decline'),
        answer(acme, id, 'decline'),
      ]);
      expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(await balanceOf(cookie)).toBe(120);
      await asked(cookie, voucher.id);
    });

    it('never gives the last voucher to two people', async () => {
      const voucher = await offer(acme, { stock: 1 });
      const people = await Promise.all([
        member(acme, 100),
        member(acme, 100),
        member(acme, 100),
      ]);
      const answers = await Promise.all(
        people.map(({ cookie }) => ask(cookie, voucher.id)),
      );
      expect(answers.map(({ status }) => status).sort()).toEqual([
        201, 409, 409,
      ]);
      await api(
        'patch',
        `/organization/vouchers/${voucher.id}`,
        acme.adminCookie,
        { stock: 2 },
      ).expect(200);
    });

    it('never spends the same points twice', async () => {
      const { cookie } = await member(acme, 100);
      const [one, two] = await Promise.all([offer(acme), offer(acme)]);
      const answers = await Promise.all([
        ask(cookie, one.id),
        ask(cookie, two.id),
        ask(cookie, one.id),
      ]);
      expect(answers.map(({ status }) => status).sort()).toEqual([
        201, 409, 409,
      ]);
      expect(await balanceOf(cookie)).toBe(0);
    });

    it('stops trading below zero', async () => {
      const { user, cookie } = await member(acme, 100);
      const { id } = await habit(acme, user);
      await tick(cookie, id);
      const cheap = await offer(acme, { points: 1 });
      await asked(cookie, (await offer(acme, { points: 105 })).id);
      await tick(cookie, id, today, null);
      expect(await balanceOf(cookie)).toBe(-5);
      await ask(cookie, cheap.id).expect(409);
    });
  });

  describe('privacy', () => {
    it("keeps a member's points from the admin, the coach and other members", async () => {
      const { user } = await member(acme, 70);
      const someone = await member(acme);
      const readAs = (id: string, role: UserRole) =>
        prisma.withTenantContext({ id, organizationId: acme.id, role }, (tx) =>
          tx.pointEntry.findMany({ where: { userId: user.id } }),
        );
      expect(await readAs(user.id, 'MEMBER')).toHaveLength(1);
      expect(await readAs(acme.admin.id, 'ORG_ADMIN')).toEqual([]);
      expect(await readAs(acme.coach.id, 'COACH')).toEqual([]);
      expect(await readAs(someone.user.id, 'MEMBER')).toEqual([]);
    });

    it('lets an admin add only the points of a request they declined', async () => {
      const { user } = await member(acme);
      await expect(
        prisma.withTenantContext(
          { id: acme.admin.id, organizationId: acme.id, role: 'ORG_ADMIN' },
          (tx) =>
            tx.pointEntry.createMany({
              data: [
                {
                  organizationId: acme.id,
                  userId: user.id,
                  amount: 1000,
                  reason: 'VOUCHER_RETURNED',
                  date: dbDate(today),
                },
              ],
            }),
        ),
      ).rejects.toThrow(/row-level security/);
    });
  });
});
