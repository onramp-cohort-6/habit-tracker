import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { User } from '@repo/db';
import { PrismaService } from '../database/prisma.service';
import { PointsService } from '../rewards/points.service';
import {
  CHECK_IN_CHANGED_HOOK,
  type CheckInChangedHook,
} from './check-in-changed.hook';
import { CheckInsService } from './check-ins.service';

describe('CheckInsService', () => {
  let service: CheckInsService;

  const prisma = {
    habit: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    habitCheckIn: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
  };

  // Runs the callback against the same mock, as if inside the tenant transaction
  // (a plain function, so jest.resetAllMocks() keeps it working)
  const runInTenantContext = (
    _user: unknown,
    fn: (tx: typeof prisma) => unknown,
  ) => fn(prisma);

  const onCheckInChanged = jest.fn();
  const points = { lock: jest.fn(), applyCheckIn: jest.fn() };
  const hook: CheckInChangedHook = {
    onCheckInChanged,
  };

  const caller = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'member@cadence.dev',
    name: 'Member One',
    role: 'MEMBER',
    organizationId: '22222222-2222-4222-8222-222222222222',
    timezone: 'Asia/Beirut',
    isConfirmed: true,
    onboardingCompleted: true,
  } as User;

  const careerArea = {
    id: '33333333-3333-4333-8333-333333333331',
    key: 'career',
    name: 'Career',
    colorHex: '#3B82F6',
    sortOrder: 1,
  };

  const healthArea = {
    id: '33333333-3333-4333-8333-333333333332',
    key: 'health',
    name: 'Health',
    colorHex: '#10B981',
    sortOrder: 2,
  };

  const dailyHealthHabit = {
    id: '44444444-4444-4444-8444-444444444401',
    organizationId: caller.organizationId!,
    userId: caller.id,
    lifeAreaId: healthArea.id,
    title: 'Morning Walk',
    notes: '20 min outside',
    frequencyType: 'DAILY' as const,
    frequencyConfig: null,
    isArchived: false,
    parentHabitId: null,
    createdAt: new Date('2026-12-01T08:00:00.000Z'),
    updatedAt: new Date('2026-12-01T08:00:00.000Z'),
    lifeArea: healthArea,
    goalId: null,
    goal: null,
    coachId: null,
    coach: null,
    organization: { name: 'TechCorp', type: 'ORGANIZATION' as const },
  };

  const weekdaysCareerHabit = {
    id: '44444444-4444-4444-8444-444444444402',
    organizationId: caller.organizationId!,
    userId: caller.id,
    lifeAreaId: careerArea.id,
    title: 'Deep Work Block',
    notes: null,
    frequencyType: 'WEEKDAYS' as const,
    frequencyConfig: null,
    isArchived: false,
    parentHabitId: null,
    createdAt: new Date('2026-12-01T08:00:00.000Z'),
    updatedAt: new Date('2026-12-01T08:00:00.000Z'),
    lifeArea: careerArea,
    goalId: null,
    goal: null,
    coachId: null,
    coach: null,
    organization: { name: 'TechCorp', type: 'ORGANIZATION' as const },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    onCheckInChanged.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CheckInsService,
        {
          provide: PrismaService,
          useValue: {
            ...prisma,
            withTenantContext: runInTenantContext,
            withMemberCrossOrgContext: runInTenantContext,
          },
        },
        { provide: PointsService, useValue: points },
        { provide: CHECK_IN_CHANGED_HOOK, useValue: hook },
      ],
    }).compile();

    service = module.get(CheckInsService);
    jest
      .spyOn(service as unknown as { now: () => Date }, 'now')
      .mockReturnValue(new Date('2026-12-19T10:00:00.000Z')); // Saturday
  });

  describe('getCheckInsForDay', () => {
    it('defaults to today in Asia/Beirut (UTC+2) even when UTC is previous day', async () => {
      // 2026-12-19 22:30 UTC is 2026-12-20 00:30 in Asia/Beirut (UTC+2)
      jest
        .spyOn(service as unknown as { now: () => Date }, 'now')
        .mockReturnValue(new Date('2026-12-19T22:30:00.000Z'));
      prisma.habit.findMany.mockResolvedValue([dailyHealthHabit]);
      prisma.habitCheckIn.findMany.mockResolvedValue([]);

      const result = await service.getCheckInsForDay(caller, {});
      expect(result.date).toBe('2026-12-20');
    });

    it('keeps 23:30 Asia/Beirut on the same local calendar day', async () => {
      // 2026-12-19 21:30 UTC is 2026-12-19 23:30 in Asia/Beirut (UTC+2)
      jest
        .spyOn(service as unknown as { now: () => Date }, 'now')
        .mockReturnValue(new Date('2026-12-19T21:30:00.000Z'));
      prisma.habit.findMany.mockResolvedValue([dailyHealthHabit]);
      prisma.habitCheckIn.findMany.mockResolvedValue([]);

      const result = await service.getCheckInsForDay(caller, {});
      expect(result.date).toBe('2026-12-19');
    });

    it('rejects future dates with BadRequestException', async () => {
      await expect(
        service.getCheckInsForDay(caller, { date: '2026-12-20' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('filters active habits by schedule, groups by life area sortOrder, and includes streaks', async () => {
      // 2026-12-19 is Saturday: WEEKDAYS habit is excluded, DAILY habit is included
      prisma.habit.findMany.mockResolvedValue([
        dailyHealthHabit,
        weekdaysCareerHabit,
      ]);
      prisma.habitCheckIn.findMany.mockResolvedValue([
        {
          id: '55555555-5555-4555-8555-555555555501',
          habitId: dailyHealthHabit.id,
          checkInDate: new Date('2026-12-19T00:00:00.000Z'),
          status: 'COMPLETED',
          note: 'Great walk',
        },
        {
          id: '55555555-5555-4555-8555-555555555502',
          habitId: dailyHealthHabit.id,
          checkInDate: new Date('2026-12-18T00:00:00.000Z'),
          status: 'COMPLETED',
          note: null,
        },
      ]);

      const result = await service.getCheckInsForDay(caller, {
        date: '2026-12-19',
      });

      expect(result.totalScheduled).toBe(1);
      expect(result.totalCompleted).toBe(1);
      expect(result.groups).toHaveLength(1);
      expect(result.groups[0]?.lifeArea.name).toBe('Health');
      expect(result.groups[0]?.completedCount).toBe(1);
      expect(result.groups[0]?.scheduledCount).toBe(1);
      expect(result.groups[0]?.habits[0]).toMatchObject({
        habitId: dailyHealthHabit.id,
        status: 'COMPLETED',
        note: 'Great walk',
        currentStreak: 2,
      });
    });

    it('sorts groups by lifeArea.sortOrder and handles weekdays on Friday', async () => {
      // 2026-12-18 is Friday
      prisma.habit.findMany.mockResolvedValue([
        dailyHealthHabit,
        weekdaysCareerHabit,
      ]);
      prisma.habitCheckIn.findMany.mockResolvedValue([]);

      const result = await service.getCheckInsForDay(caller, {
        date: '2026-12-18',
      });

      expect(result.totalScheduled).toBe(2);
      expect(result.totalCompleted).toBe(0);
      expect(result.groups.map((g) => g.lifeArea.name)).toEqual([
        'Career',
        'Health',
      ]);
    });
  });

  describe('upsertCheckIn', () => {
    it('rejects future dates with BadRequestException', async () => {
      await expect(
        service.upsertCheckIn(caller, dailyHealthHabit.id, '2026-12-20', {
          status: 'COMPLETED',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.habit.findFirst).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when habit is not owned by caller in org', async () => {
      prisma.habit.findFirst.mockResolvedValue(null);

      await expect(
        service.upsertCheckIn(caller, dailyHealthHabit.id, '2026-12-19', {
          status: 'COMPLETED',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.habit.findFirst).toHaveBeenCalledWith({
        where: {
          id: dailyHealthHabit.id,
          userId: caller.id,
        },
        select: {
          id: true,
          organizationId: true,
          isArchived: true,
          coachId: true,
          parentHabitId: true,
          frequencyType: true,
          frequencyConfig: true,
        },
      });
    });

    it('updates the points in the same transaction, after taking their lock', async () => {
      const order: string[] = [];
      const record = (step: string) => () => {
        order.push(step);
        return Promise.resolve();
      };
      points.lock.mockImplementation(record('lock'));
      prisma.habitCheckIn.deleteMany.mockImplementation(record('save'));
      points.applyCheckIn.mockImplementation(record('points'));
      prisma.habit.findFirst.mockResolvedValue(dailyHealthHabit);

      await service.upsertCheckIn(caller, dailyHealthHabit.id, '2026-12-18', {
        status: null,
      });
      expect(order).toEqual(['lock', 'save', 'points']);
      expect(points.applyCheckIn).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          organizationId: caller.organizationId,
          userId: caller.id,
          date: '2026-12-18',
          today: '2026-12-19',
          status: null,
        }),
      );
    });

    it('rejects new check-ins on archived habits with BadRequestException', async () => {
      prisma.habit.findFirst.mockResolvedValue({
        id: dailyHealthHabit.id,
        isArchived: true,
      });

      await expect(
        service.upsertCheckIn(caller, dailyHealthHabit.id, '2026-12-19', {
          status: 'COMPLETED',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.habitCheckIn.upsert).not.toHaveBeenCalled();
    });

    it('upserts COMPLETED check-in idempotently and invokes onCheckInChanged hook', async () => {
      const now = new Date('2026-12-19T10:00:00.000Z');
      prisma.habit.findFirst.mockResolvedValue({
        id: dailyHealthHabit.id,
        organizationId: caller.organizationId,
        isArchived: false,
      });
      prisma.habitCheckIn.upsert.mockResolvedValue({
        id: '66666666-6666-4666-8666-666666666601',
        organizationId: caller.organizationId!,
        habitId: dailyHealthHabit.id,
        userId: caller.id,
        checkInDate: new Date('2026-12-19T00:00:00.000Z'),
        status: 'COMPLETED',
        note: 'Sunny morning',
        recordedAt: now,
        updatedAt: now,
      });

      const result = await service.upsertCheckIn(
        caller,
        dailyHealthHabit.id,
        '2026-12-19',
        { status: 'COMPLETED', note: 'Sunny morning' },
      );

      expect(prisma.habitCheckIn.upsert).toHaveBeenCalledWith({
        where: {
          habitId_checkInDate: {
            habitId: dailyHealthHabit.id,
            checkInDate: new Date('2026-12-19T00:00:00.000Z'),
          },
        },
        create: {
          organizationId: caller.organizationId,
          habitId: dailyHealthHabit.id,
          userId: caller.id,
          checkInDate: new Date('2026-12-19T00:00:00.000Z'),
          status: 'COMPLETED',
          note: 'Sunny morning',
        },
        update: {
          status: 'COMPLETED',
          note: 'Sunny morning',
        },
      });
      expect(onCheckInChanged).toHaveBeenCalledWith(
        expect.objectContaining({
          id: caller.id,
          organizationId: caller.organizationId,
          role: 'MEMBER',
        }),
        dailyHealthHabit.id,
      );
      expect(result).toEqual({
        id: '66666666-6666-4666-8666-666666666601',
        habitId: dailyHealthHabit.id,
        checkInDate: '2026-12-19',
        status: 'COMPLETED',
        note: 'Sunny morning',
        recordedAt: now,
        updatedAt: now,
      });
    });

    it('preserves existing note when note is omitted on status update', async () => {
      const now = new Date('2026-12-19T10:00:00.000Z');
      prisma.habit.findFirst.mockResolvedValue({
        id: dailyHealthHabit.id,
        organizationId: caller.organizationId,
        isArchived: false,
      });
      prisma.habitCheckIn.upsert.mockResolvedValue({
        id: '66666666-6666-4666-8666-666666666601',
        organizationId: caller.organizationId!,
        habitId: dailyHealthHabit.id,
        userId: caller.id,
        checkInDate: new Date('2026-12-19T00:00:00.000Z'),
        status: 'SKIPPED',
        note: 'Kept note',
        recordedAt: now,
        updatedAt: now,
      });

      await service.upsertCheckIn(caller, dailyHealthHabit.id, '2026-12-19', {
        status: 'SKIPPED',
      });

      expect(prisma.habitCheckIn.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: { status: 'SKIPPED' },
        }),
      );
    });

    it('deletes the check-in when status is null and invokes hook', async () => {
      prisma.habit.findFirst.mockResolvedValue({
        id: dailyHealthHabit.id,
        organizationId: caller.organizationId,
        isArchived: false,
      });
      prisma.habitCheckIn.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.upsertCheckIn(
        caller,
        dailyHealthHabit.id,
        '2026-12-19',
        { status: null },
      );

      expect(prisma.habitCheckIn.deleteMany).toHaveBeenCalledWith({
        where: {
          organizationId: caller.organizationId,
          userId: caller.id,
          habitId: dailyHealthHabit.id,
          checkInDate: new Date('2026-12-19T00:00:00.000Z'),
        },
      });
      expect(onCheckInChanged).toHaveBeenCalledWith(
        expect.objectContaining({
          id: caller.id,
          organizationId: caller.organizationId,
          role: 'MEMBER',
        }),
        dailyHealthHabit.id,
      );
      expect(result).toEqual({
        id: null,
        habitId: dailyHealthHabit.id,
        checkInDate: '2026-12-19',
        status: null,
        note: null,
        recordedAt: null,
        updatedAt: null,
      });
    });
  });

  describe('getHistory', () => {
    it('returns chronological per-day summaries with completion rates', async () => {
      prisma.habit.findMany.mockResolvedValue([
        dailyHealthHabit,
        weekdaysCareerHabit,
      ]);
      prisma.habitCheckIn.findMany.mockResolvedValue([
        {
          habitId: dailyHealthHabit.id,
          checkInDate: new Date('2026-12-18T00:00:00.000Z'),
          status: 'COMPLETED',
        },
        {
          habitId: weekdaysCareerHabit.id,
          checkInDate: new Date('2026-12-18T00:00:00.000Z'),
          status: 'SKIPPED',
        },
        {
          habitId: dailyHealthHabit.id,
          checkInDate: new Date('2026-12-19T00:00:00.000Z'),
          status: 'COMPLETED',
        },
      ]);

      const result = await service.getHistory(caller, {
        from: '2026-12-18',
        to: '2026-12-19',
      });

      expect(result).toEqual({
        from: '2026-12-18',
        to: '2026-12-19',
        days: [
          {
            date: '2026-12-18',
            completedCount: 1,
            skippedCount: 1,
            scheduledCount: 2,
            completionRate: 50,
          },
          {
            date: '2026-12-19',
            completedCount: 1,
            skippedCount: 0,
            scheduledCount: 1,
            completionRate: 100,
          },
        ],
      });
    });
  });
});
