import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, type User } from '@repo/db';
import { PrismaService } from '../database/prisma.service';
import { HabitsService } from './habits.service';

describe('HabitsService', () => {
  let service: HabitsService;

  const prisma = {
    lifeArea: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    goal: {
      findFirst: jest.fn(),
    },
    habit: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    habitCheckIn: {
      findMany: jest.fn(),
    },
  };

  // Runs the callback against the same mock, as if inside the tenant transaction
  // (a plain function, so jest.resetAllMocks() keeps it working)
  const runInTenantContext = (
    _user: unknown,
    fn: (tx: typeof prisma) => unknown,
  ) => fn(prisma);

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

  const lifeAreaSummary = {
    id: '33333333-3333-4333-8333-333333333333',
    key: 'health',
    name: 'Health',
    colorHex: '#10B981',
    sortOrder: 2,
  };

  const baseHabitRow = {
    id: '44444444-4444-4444-8444-444444444444',
    organizationId: caller.organizationId!,
    userId: caller.id,
    lifeAreaId: lifeAreaSummary.id,
    goalId: null,
    coachId: null,
    title: 'Morning Walk',
    notes: '20 minutes outdoors',
    frequencyType: 'DAILY' as const,
    frequencyConfig: null,
    isArchived: false,
    parentHabitId: null,
    createdAt: new Date('2026-12-10T08:00:00.000Z'),
    updatedAt: new Date('2026-12-10T08:00:00.000Z'),
    lifeArea: lifeAreaSummary,
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HabitsService,
        {
          provide: PrismaService,
          useValue: { ...prisma, withTenantContext: runInTenantContext },
        },
      ],
    }).compile();

    service = module.get(HabitsService);
  });

  describe('listHabits', () => {
    it('filters by organizationId, userId, archived, lifeAreaId, and case-insensitive q', async () => {
      prisma.habit.findMany.mockResolvedValue([baseHabitRow]);
      prisma.habitCheckIn.findMany.mockResolvedValue([]);

      const result = await service.listHabits(caller, {
        archived: false,
        lifeAreaId: lifeAreaSummary.id,
        q: 'walk',
      });

      expect(prisma.habit.findMany).toHaveBeenCalledWith({
        where: {
          organizationId: caller.organizationId,
          userId: caller.id,
          isArchived: false,
          lifeAreaId: lifeAreaSummary.id,
          title: { contains: 'walk', mode: 'insensitive' },
        },
        include: {
          lifeArea: {
            select: {
              id: true,
              key: true,
              name: true,
              colorHex: true,
              sortOrder: true,
            },
          },
          goal: { select: { title: true } },
          coach: { select: { name: true } },
          organization: { select: { name: true, type: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      expect(prisma.habitCheckIn.findMany).toHaveBeenCalledWith({
        where: {
          organizationId: caller.organizationId,
          userId: caller.id,
          habitId: { in: [baseHabitRow.id] },
          status: 'COMPLETED',
        },
        select: {
          habitId: true,
          checkInDate: true,
          status: true,
        },
      });
      expect(result.total).toBe(1);
      expect(result.habits[0]).toMatchObject({
        id: baseHabitRow.id,
        title: 'Morning Walk',
        currentStreak: 0,
      });
    });

    it('skips check-in query when no habits match', async () => {
      prisma.habit.findMany.mockResolvedValue([]);

      const result = await service.listHabits(caller, { archived: true });

      expect(prisma.habitCheckIn.findMany).not.toHaveBeenCalled();
      expect(result).toEqual({ habits: [], total: 0 });
    });
  });

  describe('create and createHabit', () => {
    it('creates a habit scoped to caller organizationId and userId', async () => {
      prisma.lifeArea.findFirst.mockResolvedValue({ id: lifeAreaSummary.id });
      prisma.habit.create.mockResolvedValue(baseHabitRow);

      const result = await service.create(caller, {
        lifeAreaId: lifeAreaSummary.id,
        title: 'Morning Walk',
        notes: '20 minutes outdoors',
        frequencyType: 'DAILY',
      });

      expect(prisma.lifeArea.findFirst).toHaveBeenCalledWith({
        where: {
          id: lifeAreaSummary.id,
          organizationId: caller.organizationId,
          isArchived: false,
          OR: [{ userId: null }, { userId: caller.id }],
        },
        select: { id: true },
      });
      expect(prisma.habit.create).toHaveBeenCalledWith({
        data: {
          organizationId: caller.organizationId,
          userId: caller.id,
          lifeAreaId: lifeAreaSummary.id,
          goalId: null,
          coachId: null,
          title: 'Morning Walk',
          notes: '20 minutes outdoors',
          frequencyType: 'DAILY',
          frequencyConfig: Prisma.DbNull,
          parentHabitId: null,
        },
        include: {
          lifeArea: {
            select: {
              id: true,
              key: true,
              name: true,
              colorHex: true,
              sortOrder: true,
            },
          },
          goal: { select: { title: true } },
          coach: { select: { name: true } },
          organization: { select: { name: true, type: true } },
        },
      });
      expect(result.currentStreak).toBe(0);
    });

    it('rejects a lifeAreaId from another organization with BadRequestException (400)', async () => {
      prisma.lifeArea.findFirst.mockResolvedValue(null);

      await expect(
        service.create(caller, {
          lifeAreaId: '99999999-9999-4999-8999-999999999999',
          title: 'Cross-tenant attempt',
          frequencyType: 'DAILY',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.habit.create).not.toHaveBeenCalled();
    });

    it('supports internal createHabit inside an external transaction client with CUSTOM_DAYS and parentHabitId', async () => {
      const parentId = '55555555-5555-4555-8555-555555555555';
      const createMock = jest.fn().mockResolvedValue({
        ...baseHabitRow,
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [1, 3, 5] },
        parentHabitId: parentId,
      });
      const tx = {
        lifeArea: {
          findFirst: jest.fn().mockResolvedValue({ id: lifeAreaSummary.id }),
        },
        habit: {
          findFirst: jest.fn().mockResolvedValue({ id: parentId }),
          create: createMock,
        },
      };

      const created = await service.createHabit(
        tx as unknown as Prisma.TransactionClient,
        {
          organizationId: caller.organizationId!,
          userId: caller.id,
          lifeAreaId: lifeAreaSummary.id,
          title: 'Strength Training',
          frequencyType: 'CUSTOM_DAYS',
          frequencyConfig: { days: [1, 3, 5] },
          parentHabitId: parentId,
        },
      );

      expect(tx.habit.findFirst).toHaveBeenCalledWith({
        where: {
          id: parentId,
          organizationId: caller.organizationId,
          userId: caller.id,
        },
        select: { id: true, lifeAreaId: true },
      });
      expect(createMock).toHaveBeenCalledTimes(1);
      const calls = createMock.mock.calls as Array<
        [
          {
            data: {
              frequencyType: string;
              frequencyConfig: unknown;
              parentHabitId: string | null;
            };
          },
        ]
      >;
      expect(calls[0]?.[0].data).toMatchObject({
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [1, 3, 5] },
        parentHabitId: parentId,
      });
      expect(created.parentHabitId).toBe(parentId);
    });

    it('rejects parentHabitId not owned by the caller in their organization', async () => {
      prisma.lifeArea.findFirst.mockResolvedValue({ id: lifeAreaSummary.id });
      prisma.habit.findFirst.mockResolvedValue(null);

      await expect(
        service.createHabit(prisma as unknown as PrismaService, {
          organizationId: caller.organizationId!,
          userId: caller.id,
          lifeAreaId: lifeAreaSummary.id,
          title: 'Forked Habit',
          frequencyType: 'X_PER_WEEK',
          frequencyConfig: { target: 2 },
          parentHabitId: '99999999-9999-4999-8999-999999999999',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a goalId not owned by the caller in their organization', async () => {
      prisma.lifeArea.findFirst.mockResolvedValue({ id: lifeAreaSummary.id });
      prisma.goal.findFirst.mockResolvedValue(null);

      await expect(
        service.create(caller, {
          lifeAreaId: lifeAreaSummary.id,
          goalId: '99999999-9999-4999-8999-999999999999',
          title: 'Habit with foreign goal',
          frequencyType: 'DAILY',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.habit.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('throws NotFoundException (404) when habit is not owned by caller in their org', async () => {
      prisma.habit.findFirst.mockResolvedValue(null);

      await expect(
        service.update(caller, baseHabitRow.id, {
          lifeAreaId: lifeAreaSummary.id,
          title: 'Updated',
          frequencyType: 'DAILY',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.habit.findFirst).toHaveBeenCalledWith({
        where: {
          id: baseHabitRow.id,
          organizationId: caller.organizationId,
          userId: caller.id,
        },
        select: { id: true, lifeAreaId: true },
      });
      expect(prisma.habit.update).not.toHaveBeenCalled();
    });

    it('rejects cross-org lifeAreaId on update with BadRequestException', async () => {
      prisma.habit.findFirst.mockResolvedValue({ id: baseHabitRow.id });
      prisma.lifeArea.findFirst.mockResolvedValue(null);

      await expect(
        service.update(caller, baseHabitRow.id, {
          lifeAreaId: '99999999-9999-4999-8999-999999999999',
          title: 'Updated',
          frequencyType: 'WEEKDAYS',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.habit.update).not.toHaveBeenCalled();
    });

    it.each([
      ['its current, archived', lifeAreaSummary.id, true],
      ['another', '99999999-9999-4999-8999-999999999999', false],
    ])(
      'lets a habit stay in %s area only if it is already there',
      async (_, currentAreaId, allowsArchived) => {
        prisma.habit.findFirst.mockResolvedValue({
          id: baseHabitRow.id,
          lifeAreaId: currentAreaId,
        });
        prisma.lifeArea.findFirst.mockResolvedValue({ id: lifeAreaSummary.id });
        prisma.habit.update.mockResolvedValue(baseHabitRow);

        await service.update(caller, baseHabitRow.id, {
          lifeAreaId: lifeAreaSummary.id,
          title: 'Updated',
          frequencyType: 'DAILY',
        });

        expect(prisma.lifeArea.findFirst).toHaveBeenCalledWith({
          where: {
            id: lifeAreaSummary.id,
            organizationId: caller.organizationId,
            ...(allowsArchived ? {} : { isArchived: false }),
            OR: [{ userId: null }, { userId: caller.id }],
          },
          select: { id: true },
        });
      },
    );

    it('updates an owned habit and returns mapped HabitResponse', async () => {
      prisma.habit.findFirst.mockResolvedValue({ id: baseHabitRow.id });
      prisma.lifeArea.findFirst.mockResolvedValue({ id: lifeAreaSummary.id });
      prisma.habit.update.mockResolvedValue({
        ...baseHabitRow,
        title: 'Read 20 Pages',
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 4 },
      });

      const result = await service.update(caller, baseHabitRow.id, {
        lifeAreaId: lifeAreaSummary.id,
        title: 'Read 20 Pages',
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 4 },
      });

      expect(prisma.habit.update).toHaveBeenCalledWith({
        where: { id: baseHabitRow.id },
        data: {
          lifeAreaId: lifeAreaSummary.id,
          title: 'Read 20 Pages',
          notes: null,
          frequencyType: 'X_PER_WEEK',
          frequencyConfig: { target: 4 },
        },
        include: {
          lifeArea: {
            select: {
              id: true,
              key: true,
              name: true,
              colorHex: true,
              sortOrder: true,
            },
          },
          goal: { select: { title: true } },
          coach: { select: { name: true } },
          organization: { select: { name: true, type: true } },
        },
      });
      expect(result.title).toBe('Read 20 Pages');
      expect(result.frequencyType).toBe('X_PER_WEEK');
    });
  });

  describe('setArchived', () => {
    it('throws NotFoundException (404) when archiving a habit owned by another user or org', async () => {
      prisma.habit.findFirst.mockResolvedValue(null);

      await expect(
        service.setArchived(caller, baseHabitRow.id, { isArchived: true }),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.habit.update).not.toHaveBeenCalled();
    });

    it('archives and unarchives an owned habit', async () => {
      prisma.habit.findFirst.mockResolvedValue({ id: baseHabitRow.id });
      prisma.habit.update
        .mockResolvedValueOnce({ ...baseHabitRow, isArchived: true })
        .mockResolvedValueOnce({ ...baseHabitRow, isArchived: false });

      const archived = await service.setArchived(caller, baseHabitRow.id, {
        isArchived: true,
      });
      expect(archived.isArchived).toBe(true);

      const unarchived = await service.setArchived(caller, baseHabitRow.id, {
        isArchived: false,
      });
      expect(unarchived.isArchived).toBe(false);
    });
  });
});
