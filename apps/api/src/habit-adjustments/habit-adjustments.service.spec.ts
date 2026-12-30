import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type AiJob, type User } from '@repo/db';
import type { AiCoachProvider } from '../ai-coaching/ai-coach.provider';
import type { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import type { AiJobsService } from '../ai-coaching/ai-jobs.service';
import type { PrismaService } from '../database/prisma.service';
import type { NotifierService } from '../notifications/notifier.service';
import type { HabitsService } from '../habits/habits.service';
import { DISMISS_COOLDOWN_MS } from './adjustment-evaluator';
import { HabitAdjustmentsService } from './habit-adjustments.service';

const FIXED_NOW = new Date('2026-12-22T12:00:00.000Z');

class TestHabitAdjustmentsService extends HabitAdjustmentsService {
  protected override now(): Date {
    return FIXED_NOW;
  }
}

describe('HabitAdjustmentsService', () => {
  const notifier = { notify: jest.fn() };
  const caller = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'member@example.com',
    name: 'Member',
    role: 'MEMBER',
    organizationId: '22222222-2222-4222-8222-222222222222',
    timezone: 'UTC',
    isConfirmed: true,
    onboardingCompleted: true,
  } as User;

  const learningArea = {
    id: '33333333-3333-4333-8333-333333333333',
    key: 'learning',
    name: 'Learning',
    colorHex: '#8B5CF6',
    sortOrder: 4,
  };

  const habitId = '44444444-4444-4444-8444-444444444444';
  const adjustmentId = '55555555-5555-4555-8555-555555555555';
  const newHabitId = '66666666-6666-4666-8666-666666666666';

  const baseHabit = {
    id: habitId,
    organizationId: caller.organizationId!,
    userId: caller.id,
    lifeAreaId: learningArea.id,
    title: 'Read 30 pages',
    notes: 'Before bed',
    frequencyType: 'DAILY' as const,
    frequencyConfig: null,
    isArchived: false,
    parentHabitId: null,
    createdAt: new Date('2026-12-01T08:00:00.000Z'),
    updatedAt: new Date('2026-12-01T08:00:00.000Z'),
    goalId: null,
    coachId: null,
    lifeArea: learningArea,
  };

  const baseAdjustment = {
    id: adjustmentId,
    organizationId: caller.organizationId!,
    userId: caller.id,
    habitId,
    coachId: null,
    requiresCoachApproval: false,
    suggestedTitle: 'Read 15 pages',
    suggestedFrequencyType: 'WEEKDAYS' as const,
    suggestedFrequencyConfig: null,
    rationale: 'Easier nightly target.',
    missCountWindow: 3,
    status: 'PENDING' as const,
    cooldownUntil: null,
    createdAt: FIXED_NOW,
    updatedAt: FIXED_NOW,
    habit: baseHabit,
  };

  const prisma = {
    habit: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    habitCheckIn: {
      findMany: jest.fn(),
    },
    organizationMembership: {
      findFirst: jest.fn(),
    },
    userProfile: {
      findFirst: jest.fn(),
    },
    aiHabitAdjustment: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    withTenantContext: jest.fn(),
    $transaction: jest.fn(),
  };

  const jobs = {
    enqueue: jest.fn(),
  };

  const registry = {
    register: jest.fn(),
  };

  const habitsService = {
    createHabit: jest.fn(),
  };

  const provider = {
    generateHabitAdjustment: jest.fn(),
  };

  let service: TestHabitAdjustmentsService;

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.withTenantContext.mockImplementation(
      (_user: User, fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    prisma.$transaction.mockImplementation(
      (fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    service = new TestHabitAdjustmentsService(
      prisma as unknown as PrismaService,
      jobs as unknown as AiJobsService,
      registry as unknown as AiHandlerRegistry,
      habitsService as unknown as HabitsService,
      provider as unknown as AiCoachProvider,
      notifier as unknown as NotifierService,
    );
  });

  it('registers the HABIT_ADJUSTMENT handler in its constructor', () => {
    expect(registry.register).toHaveBeenCalledWith(
      'HABIT_ADJUSTMENT',
      expect.any(Function),
    );
  });

  describe('onCheckInChanged', () => {
    it('enqueues a HABIT_ADJUSTMENT job with habitId + ISO week when the habit qualifies', async () => {
      prisma.habit.findFirst.mockResolvedValue(baseHabit);
      prisma.habitCheckIn.findMany.mockResolvedValue([]); // 7 misses in trailing 7d
      prisma.aiHabitAdjustment.findMany.mockResolvedValue([]);
      jobs.enqueue.mockResolvedValue({ id: 'job-1' });

      await service.onCheckInChanged(caller, habitId);

      expect(jobs.enqueue).toHaveBeenCalledWith(
        'HABIT_ADJUSTMENT',
        caller.organizationId,
        caller.id,
        { habitId },
        `habit-adjustment-${habitId}-2026-12-21`,
      );
    });

    it('does not enqueue when the habit is on track', async () => {
      prisma.habit.findFirst.mockResolvedValue(baseHabit);
      prisma.habitCheckIn.findMany.mockResolvedValue(
        [
          '2026-12-09',
          '2026-12-10',
          '2026-12-11',
          '2026-12-12',
          '2026-12-13',
          '2026-12-16',
          '2026-12-17',
          '2026-12-18',
          '2026-12-19',
          '2026-12-20',
          '2026-12-21',
          '2026-12-22',
        ].map((d) => ({
          habitId,
          checkInDate: new Date(`${d}T00:00:00.000Z`),
          status: 'COMPLETED',
        })),
      );
      prisma.aiHabitAdjustment.findMany.mockResolvedValue([]);

      await service.onCheckInChanged(caller, habitId);

      expect(jobs.enqueue).not.toHaveBeenCalled();
    });

    it('swallows unexpected errors so check-in mutations are never blocked', async () => {
      prisma.withTenantContext.mockRejectedValue(new Error('DB offline'));
      await expect(
        service.onCheckInChanged(caller, habitId),
      ).resolves.toBeUndefined();
      expect(jobs.enqueue).not.toHaveBeenCalled();
    });
  });

  describe('runDailySweep', () => {
    it('evaluates active habits in active orgs and enqueues qualifying ones', async () => {
      prisma.habit.findMany.mockResolvedValue([
        {
          ...baseHabit,
          user: { timezone: 'UTC' },
          checkIns: [],
          adjustments: [],
        },
        {
          ...baseHabit,
          id: '77777777-7777-4777-8777-777777777777',
          user: { timezone: 'UTC' },
          checkIns: [],
          adjustments: [{ status: 'PENDING', cooldownUntil: null }],
        },
      ]);
      jobs.enqueue.mockResolvedValue({ id: 'job-1' });

      const result = await service.runDailySweep();

      expect(result).toEqual({ evaluatedCount: 2, enqueuedCount: 1 });
      expect(jobs.enqueue).toHaveBeenCalledTimes(1);
      expect(jobs.enqueue).toHaveBeenCalledWith(
        'HABIT_ADJUSTMENT',
        caller.organizationId,
        caller.id,
        { habitId },
        `habit-adjustment-${habitId}-2026-12-21`,
      );
    });
  });

  describe('handleJob', () => {
    const job = {
      id: 'job-1',
      organizationId: caller.organizationId!,
      userId: caller.id,
      jobType: 'HABIT_ADJUSTMENT',
      payload: { habitId },
    } as unknown as AiJob;

    it('generates and stores a PENDING adjustment without sending PII to the provider', async () => {
      prisma.habit.findFirst
        .mockResolvedValueOnce(baseHabit)
        .mockResolvedValueOnce({ id: habitId, coachId: null });
      prisma.organizationMembership.findFirst.mockResolvedValue({
        user: { timezone: 'UTC' },
      });
      prisma.userProfile.findFirst.mockResolvedValue({
        stressLevel: 7,
        sleepHours: new Prisma.Decimal('5.5'),
      });
      prisma.aiHabitAdjustment.findMany.mockResolvedValue([]);
      prisma.habitCheckIn.findMany.mockResolvedValue([
        {
          habitId,
          checkInDate: new Date('2026-12-16T00:00:00.000Z'),
          status: 'COMPLETED',
        },
        {
          habitId,
          checkInDate: new Date('2026-12-17T00:00:00.000Z'),
          status: 'COMPLETED',
        },
        {
          habitId,
          checkInDate: new Date('2026-12-18T00:00:00.000Z'),
          status: 'COMPLETED',
        },
        {
          habitId,
          checkInDate: new Date('2026-12-19T00:00:00.000Z'),
          status: 'COMPLETED',
        },
      ]);
      provider.generateHabitAdjustment.mockResolvedValue({
        suggestedTitle: 'Read 15 pages',
        frequency: { frequencyType: 'WEEKDAYS', frequencyConfig: {} },
        rationale: 'Easier target while stressed.',
      });
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue(null);

      prisma.aiHabitAdjustment.create.mockResolvedValue({ id: 'adj-new' });

      await service.handleJob(job);

      // A private habit: the member hears about it, never a coach
      expect(notifier.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'EASIER_VERSION',
          userId: caller.id,
          eventKey: 'adjustment:adj-new',
        }),
      );

      expect(provider.generateHabitAdjustment).toHaveBeenCalledWith({
        title: 'Read 30 pages',
        frequency: { frequencyType: 'DAILY' },
        missedScheduledCount: 3,
        missRate: 43,
        stressLevel: 7,
        sleepHours: 5.5,
      });
      expect(prisma.aiHabitAdjustment.create).toHaveBeenCalledWith({
        data: {
          organizationId: caller.organizationId,
          userId: caller.id,
          habitId,
          coachId: null,
          requiresCoachApproval: false,
          suggestedTitle: 'Read 15 pages',
          suggestedFrequencyType: 'WEEKDAYS',
          suggestedFrequencyConfig: Prisma.DbNull,
          rationale: 'Easier target while stressed.',
          missCountWindow: 3,
          status: 'PENDING',
        },
      });
    });

    it('asks the coach instead when the coach gave the habit', async () => {
      prisma.habit.findFirst.mockResolvedValue({
        ...baseHabit,
        coachId: 'coach-1',
        user: { name: 'Maya' },
      });
      prisma.organizationMembership.findFirst.mockResolvedValue({
        user: { timezone: 'UTC' },
      });
      prisma.userProfile.findFirst.mockResolvedValue(null);
      prisma.aiHabitAdjustment.findMany.mockResolvedValue([]);
      prisma.habitCheckIn.findMany.mockResolvedValue([]);
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue(null);
      prisma.aiHabitAdjustment.create.mockResolvedValue({ id: 'adj-new' });
      provider.generateHabitAdjustment.mockResolvedValue({
        suggestedTitle: 'Read 15 pages',
        frequency: { frequencyType: 'WEEKDAYS' },
        rationale: 'Easier target while stressed.',
      });

      await service.handleJob(job);

      expect(notifier.notify).toHaveBeenCalledTimes(1);
      expect(notifier.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'APPROVAL_WAITING',
          userId: 'coach-1',
        }),
      );
    });

    it('skips silently when a blocking PENDING adjustment already exists', async () => {
      prisma.habit.findFirst.mockResolvedValue(baseHabit);
      prisma.organizationMembership.findFirst.mockResolvedValue({
        user: { timezone: 'UTC' },
      });
      prisma.userProfile.findFirst.mockResolvedValue(null);
      prisma.aiHabitAdjustment.findMany.mockResolvedValue([
        { status: 'PENDING', cooldownUntil: null },
      ]);
      prisma.habitCheckIn.findMany.mockResolvedValue([]);

      await service.handleJob(job);

      expect(provider.generateHabitAdjustment).not.toHaveBeenCalled();
      expect(prisma.aiHabitAdjustment.create).not.toHaveBeenCalled();
    });

    it('propagates provider errors so BullMQ retries the job', async () => {
      prisma.habit.findFirst.mockResolvedValue(baseHabit);
      prisma.organizationMembership.findFirst.mockResolvedValue({
        user: { timezone: 'UTC' },
      });
      prisma.userProfile.findFirst.mockResolvedValue(null);
      prisma.aiHabitAdjustment.findMany.mockResolvedValue([]);
      prisma.habitCheckIn.findMany.mockResolvedValue([]);
      provider.generateHabitAdjustment.mockRejectedValue(
        new Error('Ollama timeout'),
      );

      await expect(service.handleJob(job)).rejects.toThrow('Ollama timeout');
      expect(prisma.aiHabitAdjustment.create).not.toHaveBeenCalled();
    });

    it('rejects jobs without userId', async () => {
      await expect(service.handleJob({ ...job, userId: null })).rejects.toThrow(
        'HABIT_ADJUSTMENT job requires a userId',
      );
    });
  });

  describe('listPending', () => {
    it('returns PENDING adjustments for the caller scoped by org and user', async () => {
      prisma.aiHabitAdjustment.findMany.mockResolvedValue([baseAdjustment]);

      const response = await service.listPending(caller);

      expect(prisma.aiHabitAdjustment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            organizationId: caller.organizationId,
            userId: caller.id,
            status: 'PENDING',
            requiresCoachApproval: false,
            habit: { isArchived: false },
          },
        }),
      );
      expect(response.adjustments).toEqual([
        {
          id: adjustmentId,
          habitId,
          habitTitle: 'Read 30 pages',
          lifeArea: learningArea,
          suggestedTitle: 'Read 15 pages',
          suggestedFrequency: { frequencyType: 'WEEKDAYS' },
          rationale: 'Easier nightly target.',
          missCountWindow: 3,
          status: 'PENDING',
          cooldownUntil: null,
          requiresCoachApproval: false,
          coachId: null,
          memberId: caller.id,
          createdAt: FIXED_NOW,
          updatedAt: FIXED_NOW,
        },
      ]);
    });
  });

  describe('accept', () => {
    it('atomically marks ACCEPTED, archives old habit, and calls HabitsService.createHabit with parentHabitId', async () => {
      const createdHabit = {
        ...baseHabit,
        id: newHabitId,
        title: 'Read 15 pages',
        frequencyType: 'WEEKDAYS',
        parentHabitId: habitId,
        currentStreak: 0,
      };
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue(baseAdjustment);
      prisma.aiHabitAdjustment.updateMany.mockResolvedValue({ count: 1 });
      prisma.habit.updateMany.mockResolvedValue({ count: 1 });
      habitsService.createHabit.mockResolvedValue(createdHabit);

      const result = await service.accept(caller, adjustmentId);

      expect(prisma.withTenantContext).toHaveBeenCalledTimes(1);
      expect(prisma.aiHabitAdjustment.updateMany).toHaveBeenCalledWith({
        where: {
          id: adjustmentId,
          organizationId: caller.organizationId,
          userId: caller.id,
          status: 'PENDING',
        },
        data: { status: 'ACCEPTED' },
      });
      expect(prisma.habit.updateMany).toHaveBeenCalledWith({
        where: {
          id: habitId,
          organizationId: caller.organizationId,
          userId: caller.id,
          isArchived: false,
        },
        data: { isArchived: true },
      });
      expect(habitsService.createHabit).toHaveBeenCalledWith(prisma, {
        organizationId: caller.organizationId,
        userId: caller.id,
        lifeAreaId: learningArea.id,
        title: 'Read 15 pages',
        notes: 'Before bed',
        parentHabitId: habitId,
        frequencyType: 'WEEKDAYS',
      });
      expect(result.adjustment.status).toBe('ACCEPTED');
      expect(result.habit).toEqual(createdHabit);
    });

    it('throws NotFoundException when adjustment does not exist for caller', async () => {
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue(null);
      await expect(service.accept(caller, adjustmentId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ConflictException when adjustment was already processed', async () => {
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue({
        ...baseAdjustment,
        status: 'ACCEPTED',
      });
      await expect(service.accept(caller, adjustmentId)).rejects.toThrow(
        ConflictException,
      );
    });

    it('throws BadRequestException when target habit is already archived', async () => {
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue({
        ...baseAdjustment,
        habit: { ...baseHabit, isArchived: true },
      });
      await expect(service.accept(caller, adjustmentId)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('dismiss', () => {
    it('marks DISMISSED and sets cooldownUntil = now + 14 days', async () => {
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue(baseAdjustment);
      prisma.aiHabitAdjustment.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.dismiss(caller, adjustmentId);
      const expectedCooldown = new Date(
        FIXED_NOW.getTime() + DISMISS_COOLDOWN_MS,
      );

      expect(prisma.aiHabitAdjustment.updateMany).toHaveBeenCalledWith({
        where: {
          id: adjustmentId,
          organizationId: caller.organizationId,
          userId: caller.id,
          status: 'PENDING',
        },
        data: { status: 'DISMISSED', cooldownUntil: expectedCooldown },
      });
      expect(result.status).toBe('DISMISSED');
      expect(result.cooldownUntil).toEqual(expectedCooldown);
    });

    it('throws NotFoundException when adjustment does not exist', async () => {
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue(null);
      await expect(service.dismiss(caller, adjustmentId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('blocks member from accepting or dismissing a coach-approval adjustment', async () => {
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue({
        ...baseAdjustment,
        coachId: 'coach-1',
        requiresCoachApproval: true,
      });
      await expect(service.accept(caller, adjustmentId)).rejects.toThrow(
        'reviewed by your coach',
      );
      await expect(service.dismiss(caller, adjustmentId)).rejects.toThrow(
        'reviewed by your coach',
      );
    });

    it('lets the assigning coach approve an adjustment preserving goalId and coachId', async () => {
      const coach = {
        ...caller,
        id: 'coach-1',
        role: 'COACH',
      } as User;
      const goalId = 'goal-1';
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue({
        ...baseAdjustment,
        coachId: coach.id,
        requiresCoachApproval: true,
        habit: { ...baseHabit, goalId, coachId: coach.id },
      });
      const coachAssignmentFindFirst = jest
        .fn()
        .mockResolvedValue({ id: 'a-1' });
      (prisma as Record<string, unknown>).coachMemberAssignment = {
        findFirst: coachAssignmentFindFirst,
      };
      prisma.aiHabitAdjustment.updateMany.mockResolvedValue({ count: 1 });
      prisma.habit.updateMany.mockResolvedValue({ count: 1 });
      habitsService.createHabit.mockResolvedValue({
        ...baseHabit,
        id: newHabitId,
        goalId,
        coachId: coach.id,
        parentHabitId: habitId,
      });

      const res = await service.approveForCoach(coach, adjustmentId);
      expect(habitsService.createHabit).toHaveBeenCalledWith(prisma, {
        organizationId: caller.organizationId,
        userId: caller.id,
        lifeAreaId: learningArea.id,
        goalId,
        coachId: coach.id,
        title: 'Read 15 pages',
        notes: 'Before bed',
        parentHabitId: habitId,
        frequencyType: 'WEEKDAYS',
      });
      expect(res.adjustment.status).toBe('ACCEPTED');
    });

    it('throws ConflictException when dismissing an already processed adjustment', async () => {
      prisma.aiHabitAdjustment.findFirst.mockResolvedValue({
        ...baseAdjustment,
        status: 'DISMISSED',
      });
      await expect(service.dismiss(caller, adjustmentId)).rejects.toThrow(
        ConflictException,
      );
    });
  });
});
