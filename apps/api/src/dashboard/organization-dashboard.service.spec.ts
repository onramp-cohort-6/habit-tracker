import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { User } from '@repo/db';
import { PrismaService } from '../database/prisma.service';
import { OrganizationDashboardService } from './organization-dashboard.service';

describe('OrganizationDashboardService', () => {
  let service: OrganizationDashboardService;

  const prisma = {
    lifeArea: { findMany: jest.fn() },
    $queryRaw: jest.fn<
      Promise<unknown[]>,
      [TemplateStringsArray, ...string[]]
    >(),
    withTenantContext: jest.fn(),
  };

  const organizationId = '22222222-2222-4222-8222-222222222222';
  const coach = {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId,
    role: 'COACH',
    timezone: 'UTC',
  } as User;
  const areaId = '55555555-5555-4555-8555-555555555555';

  /** The SQL of every raw query, in call order. */
  const rawQueries = () =>
    prisma.$queryRaw.mock.calls.map(([sql]) => sql.join('?'));

  /** Answers the dashboard functions by name. */
  function databaseReturns(rows: {
    members?: unknown[];
    habits?: unknown[];
    checkIns?: unknown[];
  }) {
    prisma.$queryRaw.mockImplementation((sql: TemplateStringsArray) => {
      const text = sql.join('?');
      if (text.includes('organization_dashboard_members'))
        return Promise.resolve(rows.members ?? []);
      if (text.includes('organization_dashboard_habits'))
        return Promise.resolve(rows.habits ?? []);
      return Promise.resolve(rows.checkIns ?? []);
    });
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.withTenantContext.mockImplementation(
      (_user: User, fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    prisma.lifeArea.findMany.mockResolvedValue([]);
    databaseReturns({
      members: [{ userId: 'm1', name: null, sharedSince: null }],
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrganizationDashboardService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(OrganizationDashboardService);
    jest
      .spyOn(service as unknown as { now: () => Date }, 'now')
      .mockReturnValue(new Date('2026-12-20T12:00:00.000Z'));
  });

  it('rejects a caller without an organization', async () => {
    await expect(
      service.getOrganizationDashboard({ ...coach, organizationId: null }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("reads everything in the caller's tenant context", async () => {
    await service.getOrganizationDashboard(coach);

    expect(prisma.withTenantContext).toHaveBeenCalledTimes(1);
    expect(prisma.withTenantContext).toHaveBeenCalledWith(
      coach,
      expect.any(Function),
    );
  });

  it('reads one organization as an ORG_ADMIN without a user for a scheduled job', async () => {
    const result =
      await service.getScheduledOrganizationDashboard(organizationId);

    expect(prisma.withTenantContext).toHaveBeenCalledTimes(1);
    expect(prisma.withTenantContext).toHaveBeenCalledWith(
      { id: null, organizationId, role: 'ORG_ADMIN' },
      expect.any(Function),
    );
    expect(result.asOfDate).toBe('2026-12-20');
    expect(result.suppressed).toBe(true);
  });

  it('reads member data only through the dashboard functions', async () => {
    await service.getOrganizationDashboard(coach);

    const queries = rawQueries();
    expect(queries).toHaveLength(3);
    for (const sql of queries) {
      expect(sql).toMatch(
        /^\s*SELECT \* FROM organization_dashboard_(members|habits|check_ins)\(/,
      );
    }
  });

  it('only lists shared life areas', async () => {
    await service.getOrganizationDashboard(coach);

    expect(prisma.lifeArea.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId, userId: null, isArchived: false },
      }),
    );
  });

  it('loads 44 days of check-ins up to the caller’s today', async () => {
    await service.getOrganizationDashboard(coach);

    const call = prisma.$queryRaw.mock.calls.find(([sql]) =>
      sql.join('').includes('check_ins'),
    );
    expect(call?.slice(1)).toEqual(['2026-11-06', '2026-12-20']);
  });

  it('turns the returned rows into the same scores, naming only sharers', async () => {
    const sharedSince = new Date('2026-12-01T00:00:00.000Z');
    prisma.lifeArea.findMany.mockResolvedValue([
      {
        id: areaId,
        key: 'health',
        name: 'Health',
        colorHex: '#10B981',
        sortOrder: 1,
      },
    ]);
    const ids = ['m1', 'm2', 'm3', 'm4', 'm5'];
    databaseReturns({
      members: ids.map((userId, i) => ({
        userId,
        name: i === 0 ? 'Maya' : null,
        sharedSince: i === 0 ? sharedSince : null,
      })),
      habits: ids.map((userId) => ({
        id: `habit-${userId}`,
        userId,
        lifeAreaId: areaId,
        isArchived: false,
        frequencyType: 'DAILY',
        frequencyConfig: null,
      })),
      checkIns: ids.map((userId) => ({
        userId,
        habitId: `habit-${userId}`,
        checkInDate: new Date('2026-12-20T00:00:00.000Z'),
        status: 'COMPLETED',
      })),
    });

    const result = await service.getOrganizationDashboard(coach);

    expect(result).toMatchObject({
      totalMembers: 5,
      activeMembers: 5,
      suppressed: false,
    });
    expect(result.trend?.at(-1)).toMatchObject({
      date: '2026-12-20',
      completedCount: 5,
      scheduledCount: 5,
    });
    expect(result.sharedWithYou).toEqual([
      expect.objectContaining({ userId: 'm1', name: 'Maya', sharedSince }),
    ]);
  });

  it('returns a suppressed dashboard dated in the caller timezone', async () => {
    const result = await service.getOrganizationDashboard(coach);

    expect(result).toMatchObject({
      asOfDate: '2026-12-20',
      totalMembers: 1,
      activeMembers: 0,
      suppressed: true,
      sharedWithYou: [],
    });
  });
});
