import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { AiHabitAdjustment, AiJob, User } from '@repo/db';
import {
  habitAdjustmentJobPayloadSchema,
  type HabitAdjustmentAcceptResponse,
  type HabitAdjustmentListResponse,
  type HabitAdjustmentPromptContext,
  type HabitAdjustmentResponse,
} from '@repo/contracts';
import { jobTenantContext, PrismaService } from '../database/prisma.service';
import {
  AI_COACH_PROVIDER,
  type AiCoachProvider,
} from '../ai-coaching/ai-coach.provider';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';
import { type News, NotifierService } from '../notifications/notifier.service';
import { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import type { CheckInChangedHook } from '../check-ins/check-in-changed.hook';
import { addDays, isoWeekStartOf, localDateFor } from '../dashboard';
import type { AnalyticsCheckIn } from '../dashboard/analytics.types';
import { HabitsService } from '../habits/habits.service';
import {
  HABIT_LIFE_AREA_SELECT,
  fromDbDate,
  requireOrganizationId,
  toAnalyticsHabit,
  toFrequency,
  toFrequencyConfigJson,
  toUtcMidnight,
} from '../habits/habit-mapper';
import {
  DISMISS_COOLDOWN_MS,
  evaluateHabitForAdjustment,
  habitAdjustmentIdempotencyKey,
} from './adjustment-evaluator';

type AdjustmentWithHabit = AiHabitAdjustment & {
  user?: { name: string } | null;
  habit: {
    id: string;
    title: string;
    lifeAreaId: string;
    goalId: string | null;
    coachId: string | null;
    notes: string | null;
    isArchived: boolean;
    lifeArea: {
      id: string;
      key: string | null;
      name: string;
      colorHex: string;
      sortOrder: number;
    };
  };
};

const ADJUSTMENT_HABIT_INCLUDE = {
  user: { select: { name: true } },
  habit: {
    select: {
      id: true,
      title: true,
      lifeAreaId: true,
      goalId: true,
      coachId: true,
      notes: true,
      isArchived: true,
      lifeArea: { select: HABIT_LIFE_AREA_SELECT },
    },
  },
} as const;

export function toAdjustmentResponse(
  row: AdjustmentWithHabit,
): HabitAdjustmentResponse {
  return {
    id: row.id,
    habitId: row.habitId,
    habitTitle: row.habit.title,
    lifeArea: { ...row.habit.lifeArea },
    suggestedTitle: row.suggestedTitle,
    suggestedFrequency: toFrequency(
      row.suggestedFrequencyType,
      row.suggestedFrequencyConfig,
    ),
    rationale: row.rationale,
    missCountWindow: row.missCountWindow,
    status: row.status,
    cooldownUntil: row.cooldownUntil,
    requiresCoachApproval: row.requiresCoachApproval,
    coachId: row.coachId,
    memberId: row.userId,
    ...(row.user ? { memberName: row.user.name } : {}),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * An easier version goes to the member. For a habit given by a coach it goes
 * to that coach, who decides. A coach never hears about a private habit.
 */
function adjustmentNews(
  organizationId: string,
  memberId: string,
  {
    adjustmentId,
    habit,
  }: {
    adjustmentId: string;
    habit: { title: string; coachId: string | null; user: { name: string } };
  },
): News {
  const eventKey = `adjustment:${adjustmentId}`;
  return habit.coachId
    ? {
        kind: 'APPROVAL_WAITING',
        organizationId,
        userId: habit.coachId,
        title: 'A change is waiting for you',
        body: `${habit.user.name}: an easier version of “${habit.title}”`,
        link: '/coach/adjustments',
        eventKey,
      }
    : {
        kind: 'EASIER_VERSION',
        organizationId,
        userId: memberId,
        title: 'An easier version is ready',
        body: `Try a smaller step for “${habit.title}”.`,
        link: '/today',
        eventKey,
      };
}

@Injectable()
export class HabitAdjustmentsService implements CheckInChangedHook {
  private readonly logger = new Logger(HabitAdjustmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: AiJobsService,
    registry: AiHandlerRegistry,
    private readonly habitsService: HabitsService,
    @Inject(AI_COACH_PROVIDER) private readonly provider: AiCoachProvider,
    private readonly notifier: NotifierService,
  ) {
    registry.register('HABIT_ADJUSTMENT', (job) => this.handleJob(job));
  }

  protected now(): Date {
    return new Date();
  }

  async onCheckInChanged(user: User, habitId: string): Promise<void> {
    try {
      const organizationId = requireOrganizationId(user);
      const now = this.now();
      const timezone = user.timezone || 'UTC';
      const today = localDateFor(now, timezone);
      const fromDate = toUtcMidnight(addDays(today, -13));
      const toDate = toUtcMidnight(today);

      const state = await this.prisma.withTenantContext(user, async (tx) => {
        const habit = await tx.habit.findFirst({
          where: {
            id: habitId,
            organizationId,
            userId: user.id,
            isArchived: false,
          },
          select: {
            id: true,
            lifeAreaId: true,
            isArchived: true,
            frequencyType: true,
            frequencyConfig: true,
            createdAt: true,
          },
        });
        if (!habit) {
          return null;
        }

        const [checkInRows, existingAdjustments] = await Promise.all([
          tx.habitCheckIn.findMany({
            where: {
              organizationId,
              userId: user.id,
              habitId,
              checkInDate: { gte: fromDate, lte: toDate },
            },
            select: { habitId: true, checkInDate: true, status: true },
          }),
          tx.aiHabitAdjustment.findMany({
            where: {
              organizationId,
              userId: user.id,
              habitId,
              status: { in: ['PENDING', 'DISMISSED'] },
            },
            select: { status: true, cooldownUntil: true },
          }),
        ]);

        return { habit, checkInRows, existingAdjustments };
      });

      if (!state) {
        return;
      }

      const analyticsCheckIns: AnalyticsCheckIn[] = state.checkInRows.map(
        (c) => ({
          habitId: c.habitId,
          checkInDate: fromDbDate(c.checkInDate),
          status: c.status,
        }),
      );

      const evaluation = evaluateHabitForAdjustment({
        habit: {
          ...toAnalyticsHabit(state.habit),
          createdAtDate: localDateFor(state.habit.createdAt, timezone),
        },
        checkIns: analyticsCheckIns,
        existingAdjustments: state.existingAdjustments,
        today,
        now,
      });

      if (!evaluation.qualifies) {
        return;
      }

      const key = habitAdjustmentIdempotencyKey(habitId, isoWeekStartOf(today));
      await this.jobs.enqueue(
        'HABIT_ADJUSTMENT',
        organizationId,
        user.id,
        { habitId },
        key,
      );
      this.logger.log(
        `Queued habit adjustment for habit ${habitId} (${evaluation.reason})`,
      );
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      this.logger.warn(
        `Failed to evaluate habit adjustment after check-in for habit ${habitId}: ${message}`,
      );
    }
  }

  async runDailySweep(): Promise<{
    evaluatedCount: number;
    enqueuedCount: number;
  }> {
    const now = this.now();
    // Use a 15-day UTC buffer so every IANA timezone has its full trailing 14 local days.
    const earliestCheckInDate = toUtcMidnight(
      addDays(localDateFor(now, 'UTC'), -15),
    );

    // Outside the tenant role on purpose: one read across every organization.
    // Each job it finds is then enqueued within its own organization (Docs/02).
    const habits = await this.prisma.habit.findMany({
      where: {
        isArchived: false,
        organization: { status: 'ACTIVE' },
        membership: { status: 'ACTIVE' },
      },
      select: {
        id: true,
        organizationId: true,
        userId: true,
        lifeAreaId: true,
        isArchived: true,
        frequencyType: true,
        frequencyConfig: true,
        createdAt: true,
        user: { select: { timezone: true } },
        checkIns: {
          where: { checkInDate: { gte: earliestCheckInDate } },
          select: { habitId: true, checkInDate: true, status: true },
        },
        adjustments: {
          where: { status: { in: ['PENDING', 'DISMISSED'] } },
          select: { status: true, cooldownUntil: true },
        },
      },
    });

    let enqueuedCount = 0;
    for (const habit of habits) {
      try {
        const timezone = habit.user.timezone || 'UTC';
        const today = localDateFor(now, timezone);
        const analyticsCheckIns: AnalyticsCheckIn[] = habit.checkIns.map(
          (c) => ({
            habitId: c.habitId,
            checkInDate: fromDbDate(c.checkInDate),
            status: c.status,
          }),
        );

        const evaluation = evaluateHabitForAdjustment({
          habit: {
            ...toAnalyticsHabit(habit),
            createdAtDate: localDateFor(habit.createdAt, timezone),
          },
          checkIns: analyticsCheckIns,
          existingAdjustments: habit.adjustments,
          today,
          now,
        });

        if (!evaluation.qualifies) {
          continue;
        }

        const key = habitAdjustmentIdempotencyKey(
          habit.id,
          isoWeekStartOf(today),
        );
        await this.jobs.enqueue(
          'HABIT_ADJUSTMENT',
          habit.organizationId,
          habit.userId,
          { habitId: habit.id },
          key,
        );
        enqueuedCount++;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        this.logger.warn(
          `Daily sweep failed for habit ${habit.id}: ${message}`,
        );
      }
    }

    this.logger.log(
      `Daily habit adjustment sweep evaluated ${habits.length} habits and enqueued ${enqueuedCount}`,
    );
    return { evaluatedCount: habits.length, enqueuedCount };
  }

  async handleJob(job: AiJob): Promise<void> {
    if (!job.userId) {
      throw new Error('HABIT_ADJUSTMENT job requires a userId');
    }
    const userId = job.userId;
    const { habitId } = habitAdjustmentJobPayloadSchema.parse(job.payload);
    const now = this.now();

    const tenant = jobTenantContext(job.organizationId, userId);

    const state = await this.prisma.withTenantContext(tenant, async (tx) => {
      const habit = await tx.habit.findFirst({
        where: {
          id: habitId,
          organizationId: job.organizationId,
          userId,
          isArchived: false,
        },
        select: {
          id: true,
          title: true,
          lifeAreaId: true,
          isArchived: true,
          frequencyType: true,
          frequencyConfig: true,
          createdAt: true,
        },
      });
      const membership = await tx.organizationMembership.findFirst({
        where: {
          userId,
          organizationId: job.organizationId,
          status: 'ACTIVE',
        },
        select: { user: { select: { timezone: true } } },
      });
      if (!habit || !membership) {
        return null;
      }

      const timezone = membership.user.timezone || 'UTC';
      const today = localDateFor(now, timezone);
      const profile = await tx.userProfile.findFirst({
        where: { userId, organizationId: job.organizationId },
        select: { stressLevel: true, sleepHours: true },
      });
      const existingAdjustments = await tx.aiHabitAdjustment.findMany({
        where: {
          organizationId: job.organizationId,
          userId,
          habitId,
          status: { in: ['PENDING', 'DISMISSED'] },
        },
        select: { status: true, cooldownUntil: true },
      });
      const checkInRows = await tx.habitCheckIn.findMany({
        where: {
          organizationId: job.organizationId,
          userId,
          habitId,
          checkInDate: {
            gte: toUtcMidnight(addDays(today, -13)),
            lte: toUtcMidnight(today),
          },
        },
        select: { habitId: true, checkInDate: true, status: true },
      });
      return {
        habit,
        timezone,
        today,
        profile,
        existingAdjustments,
        checkInRows,
      };
    });

    if (!state) {
      this.logger.log(
        `Skipping habit adjustment job ${job.id}: habit ${habitId} is missing or archived`,
      );
      return;
    }
    const { habit, timezone, today, profile, existingAdjustments } = state;

    const analyticsCheckIns: AnalyticsCheckIn[] = state.checkInRows.map(
      (c) => ({
        habitId: c.habitId,
        checkInDate: fromDbDate(c.checkInDate),
        status: c.status,
      }),
    );

    const evaluation = evaluateHabitForAdjustment({
      habit: {
        ...toAnalyticsHabit(habit),
        createdAtDate: localDateFor(habit.createdAt, timezone),
      },
      checkIns: analyticsCheckIns,
      existingAdjustments,
      today,
      now,
    });

    if (!evaluation.qualifies) {
      this.logger.log(
        `Skipping habit adjustment job ${job.id}: habit ${habitId} no longer qualifies (${evaluation.reason})`,
      );
      return;
    }

    const context: HabitAdjustmentPromptContext = {
      title: habit.title.slice(0, 120),
      frequency: toFrequency(habit.frequencyType, habit.frequencyConfig),
      missedScheduledCount: evaluation.missCountWindow,
      missRate: evaluation.missRate,
      stressLevel: profile?.stressLevel ?? null,
      sleepHours:
        profile?.sleepHours !== null && profile?.sleepHours !== undefined
          ? Number(profile.sleepHours)
          : null,
    };

    const output = await this.provider.generateHabitAdjustment(context);

    const created = await this.prisma.withTenantContext(tenant, async (tx) => {
      const currentHabit = await tx.habit.findFirst({
        where: {
          id: habitId,
          organizationId: job.organizationId,
          userId,
          isArchived: false,
        },
        select: {
          id: true,
          title: true,
          coachId: true,
          user: { select: { name: true } },
        },
      });
      if (!currentHabit) {
        return null;
      }

      const blocking = await tx.aiHabitAdjustment.findFirst({
        where: {
          organizationId: job.organizationId,
          userId,
          habitId,
          OR: [
            { status: 'PENDING' },
            { status: 'DISMISSED', cooldownUntil: { gt: now } },
          ],
        },
        select: { id: true },
      });
      if (blocking) {
        return null;
      }

      const adjustment = await tx.aiHabitAdjustment.create({
        data: {
          organizationId: job.organizationId,
          userId,
          habitId,
          coachId: currentHabit.coachId ?? null,
          requiresCoachApproval: Boolean(currentHabit.coachId),
          suggestedTitle: output.suggestedTitle,
          suggestedFrequencyType: output.frequency.frequencyType,
          suggestedFrequencyConfig: toFrequencyConfigJson(output.frequency),
          rationale: output.rationale,
          missCountWindow: evaluation.missCountWindow,
          status: 'PENDING',
        },
      });
      return { adjustmentId: adjustment.id, habit: currentHabit };
    });
    if (!created) return;
    await this.notifier.notify(
      adjustmentNews(job.organizationId, userId, created),
    );

    this.logger.log(
      `Stored AI habit adjustment for habit ${habitId} (job ${job.id})`,
    );
  }

  async listPending(caller: User): Promise<HabitAdjustmentListResponse> {
    const organizationId = requireOrganizationId(caller);

    const rows = await this.prisma.withTenantContext(caller, (tx) =>
      tx.aiHabitAdjustment.findMany({
        where: {
          organizationId,
          userId: caller.id,
          status: 'PENDING',
          requiresCoachApproval: false,
          habit: { isArchived: false },
        },
        include: ADJUSTMENT_HABIT_INCLUDE,
        orderBy: { createdAt: 'desc' },
      }),
    );

    return { adjustments: rows.map(toAdjustmentResponse) };
  }

  async accept(
    caller: User,
    adjustmentId: string,
  ): Promise<HabitAdjustmentAcceptResponse> {
    const organizationId = requireOrganizationId(caller);

    const result = await this.prisma.withTenantContext(caller, async (tx) => {
      const existing = await tx.aiHabitAdjustment.findFirst({
        where: {
          id: adjustmentId,
          organizationId,
          userId: caller.id,
        },
        include: ADJUSTMENT_HABIT_INCLUDE,
      });

      if (!existing) {
        throw new NotFoundException('Habit adjustment not found');
      }
      if (existing.requiresCoachApproval) {
        throw new ForbiddenException(
          'This coach-assigned habit adjustment must be reviewed by your coach',
        );
      }
      if (existing.status !== 'PENDING') {
        throw new ConflictException(
          'Habit adjustment has already been processed',
        );
      }
      if (existing.habit.isArchived) {
        throw new BadRequestException(
          'Cannot accept an adjustment for an archived habit',
        );
      }

      const claimed = await tx.aiHabitAdjustment.updateMany({
        where: {
          id: adjustmentId,
          organizationId,
          userId: caller.id,
          status: 'PENDING',
        },
        data: { status: 'ACCEPTED' },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'Habit adjustment has already been processed',
        );
      }

      const archived = await tx.habit.updateMany({
        where: {
          id: existing.habitId,
          organizationId,
          userId: caller.id,
          isArchived: false,
        },
        data: { isArchived: true },
      });
      if (archived.count !== 1) {
        throw new BadRequestException(
          'Cannot accept an adjustment for an archived habit',
        );
      }

      const frequency = toFrequency(
        existing.suggestedFrequencyType,
        existing.suggestedFrequencyConfig,
      );
      const habit = await this.habitsService.createHabit(tx, {
        organizationId,
        userId: caller.id,
        lifeAreaId: existing.habit.lifeAreaId,
        title: existing.suggestedTitle,
        notes: existing.habit.notes,
        parentHabitId: existing.habitId,
        ...frequency,
      });

      return {
        adjustment: toAdjustmentResponse({
          ...existing,
          status: 'ACCEPTED',
          updatedAt: this.now(),
        }),
        habit,
      };
    });

    this.logger.log(
      `Accepted habit adjustment ${adjustmentId} -> created habit ${result.habit.id}`,
    );
    return result;
  }

  async dismiss(
    caller: User,
    adjustmentId: string,
  ): Promise<HabitAdjustmentResponse> {
    const organizationId = requireOrganizationId(caller);
    const now = this.now();
    const cooldownUntil = new Date(now.getTime() + DISMISS_COOLDOWN_MS);

    const response = await this.prisma.withTenantContext(caller, async (tx) => {
      const existing = await tx.aiHabitAdjustment.findFirst({
        where: {
          id: adjustmentId,
          organizationId,
          userId: caller.id,
        },
        include: ADJUSTMENT_HABIT_INCLUDE,
      });

      if (!existing) {
        throw new NotFoundException('Habit adjustment not found');
      }
      if (existing.requiresCoachApproval) {
        throw new ForbiddenException(
          'This coach-assigned habit adjustment must be reviewed by your coach',
        );
      }
      if (existing.status !== 'PENDING') {
        throw new ConflictException(
          'Habit adjustment has already been processed',
        );
      }

      const claimed = await tx.aiHabitAdjustment.updateMany({
        where: {
          id: adjustmentId,
          organizationId,
          userId: caller.id,
          status: 'PENDING',
        },
        data: { status: 'DISMISSED', cooldownUntil },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'Habit adjustment has already been processed',
        );
      }

      return toAdjustmentResponse({
        ...existing,
        status: 'DISMISSED',
        cooldownUntil,
        updatedAt: now,
      });
    });

    this.logger.log(
      `Dismissed habit adjustment ${adjustmentId} until ${cooldownUntil.toISOString()}`,
    );
    return response;
  }

  // ─── Coach approval for AI adjustments on coach-assigned habits (OHT-51) ──

  async listPendingForCoach(
    coach: User,
    memberId?: string,
  ): Promise<HabitAdjustmentListResponse> {
    const organizationId = requireOrganizationId(coach);
    const rows = await this.prisma.withTenantContext(coach, (tx) =>
      tx.aiHabitAdjustment.findMany({
        where: {
          organizationId,
          coachId: coach.id,
          requiresCoachApproval: true,
          status: 'PENDING',
          ...(memberId ? { userId: memberId } : {}),
          habit: { isArchived: false },
        },
        include: ADJUSTMENT_HABIT_INCLUDE,
        orderBy: { createdAt: 'desc' },
      }),
    );
    return { adjustments: rows.map(toAdjustmentResponse) };
  }

  async approveForCoach(
    coach: User,
    adjustmentId: string,
  ): Promise<HabitAdjustmentAcceptResponse> {
    const organizationId = requireOrganizationId(coach);

    const { memberId, ...result } = await this.prisma.withTenantContext(
      coach,
      async (tx) => {
        const existing = await tx.aiHabitAdjustment.findFirst({
          where: {
            id: adjustmentId,
            organizationId,
            coachId: coach.id,
            requiresCoachApproval: true,
          },
          include: ADJUSTMENT_HABIT_INCLUDE,
        });
        if (!existing) {
          throw new NotFoundException('Habit adjustment not found');
        }
        if (existing.status !== 'PENDING') {
          throw new ConflictException(
            'Habit adjustment has already been processed',
          );
        }
        if (existing.habit.isArchived) {
          throw new BadRequestException(
            'Cannot approve an adjustment for an archived habit',
          );
        }

        const assignment = await tx.coachMemberAssignment.findFirst({
          where: {
            organizationId,
            coachId: coach.id,
            memberId: existing.userId,
            unassignedAt: null,
          },
          select: { id: true },
        });
        if (!assignment) {
          throw new ForbiddenException('This member is not assigned to you');
        }

        const claimed = await tx.aiHabitAdjustment.updateMany({
          where: {
            id: adjustmentId,
            organizationId,
            coachId: coach.id,
            status: 'PENDING',
          },
          data: { status: 'ACCEPTED' },
        });
        if (claimed.count !== 1) {
          throw new ConflictException(
            'Habit adjustment has already been processed',
          );
        }

        const archived = await tx.habit.updateMany({
          where: {
            id: existing.habitId,
            organizationId,
            userId: existing.userId,
            coachId: coach.id,
            isArchived: false,
          },
          data: { isArchived: true },
        });
        if (archived.count !== 1) {
          throw new BadRequestException(
            'Cannot approve an adjustment for an archived habit',
          );
        }

        const frequency = toFrequency(
          existing.suggestedFrequencyType,
          existing.suggestedFrequencyConfig,
        );
        const habit = await this.habitsService.createHabit(tx, {
          organizationId,
          userId: existing.userId,
          lifeAreaId: existing.habit.lifeAreaId,
          goalId: existing.habit.goalId,
          coachId: coach.id,
          title: existing.suggestedTitle,
          notes: existing.habit.notes,
          parentHabitId: existing.habitId,
          ...frequency,
        });

        return {
          memberId: existing.userId,
          adjustment: toAdjustmentResponse({
            ...existing,
            status: 'ACCEPTED',
            updatedAt: this.now(),
          }),
          habit,
        };
      },
    );

    this.logger.log(
      `Coach ${coach.id} approved adjustment ${adjustmentId} -> created habit ${result.habit.id}`,
    );
    await this.notifier.notify({
      kind: 'COACH_UPDATE',
      organizationId,
      userId: memberId,
      title: `${coach.name} made a habit easier for you`,
      body: result.habit.title,
      link: '/today',
      eventKey: `adjustment:${adjustmentId}`,
    });
    return result;
  }

  async dismissForCoach(
    coach: User,
    adjustmentId: string,
  ): Promise<HabitAdjustmentResponse> {
    const organizationId = requireOrganizationId(coach);
    const now = this.now();
    const cooldownUntil = new Date(now.getTime() + DISMISS_COOLDOWN_MS);

    return this.prisma.withTenantContext(coach, async (tx) => {
      const existing = await tx.aiHabitAdjustment.findFirst({
        where: {
          id: adjustmentId,
          organizationId,
          coachId: coach.id,
          requiresCoachApproval: true,
        },
        include: ADJUSTMENT_HABIT_INCLUDE,
      });
      if (!existing) {
        throw new NotFoundException('Habit adjustment not found');
      }
      if (existing.status !== 'PENDING') {
        throw new ConflictException(
          'Habit adjustment has already been processed',
        );
      }
      const claimed = await tx.aiHabitAdjustment.updateMany({
        where: {
          id: adjustmentId,
          organizationId,
          coachId: coach.id,
          status: 'PENDING',
        },
        data: { status: 'DISMISSED', cooldownUntil },
      });
      if (claimed.count !== 1) {
        throw new ConflictException(
          'Habit adjustment has already been processed',
        );
      }
      return toAdjustmentResponse({
        ...existing,
        status: 'DISMISSED',
        cooldownUntil,
        updatedAt: now,
      });
    });
  }
}
