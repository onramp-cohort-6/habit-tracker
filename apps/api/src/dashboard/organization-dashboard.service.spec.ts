import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { User } from '@repo/db';
import { PrismaService } from '../database/prisma.service';
import { OrganizationDashboardService } from './organization-dashboard.service';

describe('OrganizationDashboardService', () => {
  let service: OrganizationDashboardService;

  const prisma = {
    user: { findMany: jest.fn() },
    lifeArea: { findMany: jest.fn() },
    habit: { findMany: jest.fn() },
    habitCheckIn: { findMany: jest.fn() },
    sharingConsent: { findMany: jest.fn() },
  };

  const organizationId = '22222222-2222-4222-8222-222222222222';
  const coach = {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId,
    role: 'COACH',
    timezone: 'UTC',
  } as User;
  const member = { id: '44444444-4444-4444-8444-444444444444', name: 'Maya' };

  /** The `where` of a mocked findMany's first call. */
  const whereOf = (mock: jest.Mock): Record<string, unknown> =>
    (mock.mock.calls[0] as [{ where: Record<string, unknown> }])[0].where;

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.user.findMany.mockResolvedValue([member]);
    prisma.lifeArea.findMany.mockResolvedValue([]);
    prisma.habit.findMany.mockResolvedValue([]);
    prisma.habitCheckIn.findMany.mockResolvedValue([]);
    prisma.sharingConsent.findMany.mockResolvedValue([]);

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

  it("scopes every query to the caller's organization", async () => {
    await service.getOrganizationDashboard(coach);

    for (const mock of [
      prisma.user.findMany,
      prisma.lifeArea.findMany,
      prisma.habit.findMany,
      prisma.habitCheckIn.findMany,
      prisma.sharingConsent.findMany,
    ]) {
      expect(whereOf(mock)).toMatchObject({ organizationId });
    }
  });

  it('only aggregates MEMBER users and shared life areas', async () => {
    await service.getOrganizationDashboard(coach);

    expect(whereOf(prisma.user.findMany)).toEqual({
      organizationId,
      role: 'MEMBER',
    });
    expect(whereOf(prisma.lifeArea.findMany)).toMatchObject({ userId: null });
    expect(whereOf(prisma.habit.findMany)).toMatchObject({
      userId: { in: [member.id] },
    });
  });

  it('only reads active SUMMARY_ONLY consents', async () => {
    await service.getOrganizationDashboard(coach);

    expect(whereOf(prisma.sharingConsent.findMany)).toMatchObject({
      scope: 'SUMMARY_ONLY',
      revokedAt: null,
    });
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
