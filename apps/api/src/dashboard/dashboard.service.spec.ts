import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { User } from '@repo/db';
import { PrismaService } from '../database/prisma.service';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let service: DashboardService;

  const prisma = {
    lifeArea: { findMany: jest.fn() },
    habit: { findMany: jest.fn() },
    habitCheckIn: { findMany: jest.fn() },
    withTenantContext: jest.fn(),
  };

  const caller = {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId: '22222222-2222-4222-8222-222222222222',
    timezone: 'Asia/Beirut',
  } as User;

  const lifeAreas = [
    {
      id: '33333333-3333-4333-8333-333333333301',
      key: 'career',
      name: 'Career',
      colorHex: '#3B82F6',
      sortOrder: 1,
    },
    {
      id: '33333333-3333-4333-8333-333333333302',
      key: 'health',
      name: 'Health',
      colorHex: '#10B981',
      sortOrder: 2,
    },
  ];

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.withTenantContext.mockImplementation(
      (_user: User, fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(DashboardService);
    jest
      .spyOn(service as unknown as { now: () => Date }, 'now')
      .mockReturnValue(new Date('2026-12-19T12:00:00.000Z')); // Saturday
  });

  it('rejects a user without an organizationId', async () => {
    await expect(
      service.getMemberDashboard({ ...caller, organizationId: null }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns zeroed metrics and 30 heatmap cells for a brand-new user with no habits', async () => {
    prisma.lifeArea.findMany.mockResolvedValue(lifeAreas);
    prisma.habit.findMany.mockResolvedValue([]);
    prisma.habitCheckIn.findMany.mockResolvedValue([]);

    const result = await service.getMemberDashboard(caller);

    expect(result.asOfDate).toBe('2026-12-19');
    expect(result.overallScore).toBe(0);
    expect(result.currentStreak).toBe(0);
    expect(result.bestStreak).toBe(0);
    expect(result.todayProgress).toEqual({ completed: 0, scheduled: 0 });
    expect(result.totalActiveHabits).toBe(0);
    expect(result.heatmap).toHaveLength(30);
    expect(result.lifeAreaCompletions).toHaveLength(2);
    expect(result.lifeAreaCompletions[0]?.completionPercent).toBe(0);
  });

  it('computes score, streaks, today progress, area completions, and heatmap using J2 functions', async () => {
    prisma.lifeArea.findMany.mockResolvedValue(lifeAreas);
    prisma.habit.findMany.mockResolvedValue([
      {
        id: 'h-health',
        lifeAreaId: lifeAreas[1]!.id,
        isArchived: false,
        frequencyType: 'DAILY',
        frequencyConfig: null,
      },
      {
        id: 'h-career',
        lifeAreaId: lifeAreas[0]!.id,
        isArchived: false,
        frequencyType: 'WEEKDAYS',
        frequencyConfig: null,
      },
    ]);
    prisma.habitCheckIn.findMany.mockResolvedValue([
      {
        habitId: 'h-health',
        checkInDate: new Date('2026-12-19T00:00:00.000Z'),
        status: 'COMPLETED',
      },
      {
        habitId: 'h-health',
        checkInDate: new Date('2026-12-18T00:00:00.000Z'),
        status: 'COMPLETED',
      },
      {
        habitId: 'h-career',
        checkInDate: new Date('2026-12-18T00:00:00.000Z'),
        status: 'COMPLETED',
      },
    ]);

    const result = await service.getMemberDashboard(caller);

    expect(result.asOfDate).toBe('2026-12-19');
    expect(result.totalActiveHabits).toBe(2);
    expect(result.todayProgress).toEqual({ completed: 1, scheduled: 1 });
    expect(result.currentStreak).toBe(2);
    expect(result.bestStreak).toBe(2);
    expect(result.overallScore).toBeGreaterThan(0);
    expect(result.overallScore).toBeLessThanOrEqual(100);
    expect(result.heatmap).toHaveLength(30);
    expect(result.heatmap[29]).toEqual({
      date: '2026-12-19',
      completedCount: 1,
      scheduledCount: 1,
      intensityLevel: 4,
    });
    expect(prisma.habit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: caller.organizationId,
          userId: caller.id,
        },
      }),
    );
  });

  it('respects user timezone when resolving asOfDate', async () => {
    jest
      .spyOn(service as unknown as { now: () => Date }, 'now')
      .mockReturnValue(new Date('2026-12-19T22:30:00.000Z')); // 2026-12-20 00:30 in Asia/Beirut
    prisma.lifeArea.findMany.mockResolvedValue([]);
    prisma.habit.findMany.mockResolvedValue([]);
    prisma.habitCheckIn.findMany.mockResolvedValue([]);

    const result = await service.getMemberDashboard(caller);
    expect(result.asOfDate).toBe('2026-12-20');
  });
});
