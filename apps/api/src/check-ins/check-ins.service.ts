import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { User } from '@repo/db';
import type {
  CheckInLifeAreaGroup,
  CheckInResponse,
  CheckInsForDayRequest,
  CheckInsForDayResponse,
  CheckInStatus,
  CheckInUpsertRequest,
  DailyHabitCheckInItem,
  HistoryDaySummary,
  HistoryRequest,
  HistoryResponse,
  IsoDateString,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import {
  addDays,
  calculateStreak,
  isScheduledOn,
  localDateFor,
} from '../dashboard';
import type { AnalyticsCheckIn } from '../dashboard/analytics.types';
import {
  HABIT_LIFE_AREA_SELECT,
  fromDbDate,
  requireOrganizationId,
  toAnalyticsHabit,
  toFrequency,
  toUtcMidnight,
} from '../habits/habit-mapper';
import { PointsService } from '../rewards/points.service';
import {
  CHECK_IN_CHANGED_HOOK,
  type CheckInChangedHook,
} from './check-in-changed.hook';

@Injectable()
export class CheckInsService {
  private readonly logger = new Logger(CheckInsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly points: PointsService,
    @Optional()
    @Inject(CHECK_IN_CHANGED_HOOK)
    private readonly checkInChangedHook?: CheckInChangedHook,
  ) {}

  protected now(): Date {
    return new Date();
  }

  private todayFor(user: User): IsoDateString {
    return localDateFor(this.now(), user.timezone || 'UTC');
  }

  async getCheckInsForDay(
    user: User,
    query: CheckInsForDayRequest,
  ): Promise<CheckInsForDayResponse> {
    requireOrganizationId(user);
    const today = this.todayFor(user);
    const targetDate = query.date ?? today;

    if (targetDate > today) {
      throw new BadRequestException('Cannot view check-ins for a future date');
    }

    const { scheduledRows, checkInRows } =
      await this.prisma.withMemberCrossOrgContext(user, async (tx) => {
        const habitRows = await tx.habit.findMany({
          where: {
            userId: user.id,
            isArchived: false,
          },
          include: {
            lifeArea: { select: HABIT_LIFE_AREA_SELECT },
            goal: { select: { title: true } },
            coach: { select: { name: true } },
            organization: { select: { name: true, type: true } },
          },
          orderBy: { createdAt: 'asc' },
        });

        // Omit createdAtDate so users can backfill past scheduled days for active habits
        const scheduledRows = habitRows.filter((row) =>
          isScheduledOn(toAnalyticsHabit(row), targetDate),
        );
        if (scheduledRows.length === 0) {
          return { scheduledRows, checkInRows: [] };
        }

        const checkInRows = await tx.habitCheckIn.findMany({
          where: {
            userId: user.id,
            habitId: { in: scheduledRows.map((row) => row.id) },
            checkInDate: { lte: toUtcMidnight(today) },
          },
          select: {
            id: true,
            habitId: true,
            checkInDate: true,
            status: true,
            note: true,
          },
        });
        return { scheduledRows, checkInRows };
      });

    if (scheduledRows.length === 0) {
      return {
        date: targetDate,
        totalCompleted: 0,
        totalScheduled: 0,
        groups: [],
      };
    }

    const analyticsCheckIns: AnalyticsCheckIn[] = checkInRows.map((c) => ({
      habitId: c.habitId,
      checkInDate: fromDbDate(c.checkInDate),
      status: c.status,
    }));

    const checkInForTargetDate = new Map<
      string,
      { status: CheckInStatus; note: string | null }
    >();
    for (const c of checkInRows) {
      if (fromDbDate(c.checkInDate) === targetDate) {
        checkInForTargetDate.set(c.habitId, {
          status: c.status,
          note: c.note,
        });
      }
    }

    const groupMap = new Map<string, CheckInLifeAreaGroup>();
    let totalCompleted = 0;

    for (const row of scheduledRows) {
      const targetEntry = checkInForTargetDate.get(row.id);
      const status = targetEntry?.status ?? null;
      const note = targetEntry?.note ?? null;
      const isCompleted = status === 'COMPLETED';
      if (isCompleted) {
        totalCompleted++;
      }

      const streak = calculateStreak(
        toAnalyticsHabit(row),
        analyticsCheckIns,
        today,
      );

      const item: DailyHabitCheckInItem = {
        habitId: row.id,
        organizationId: row.organizationId,
        organizationName: row.organization.name,
        organizationType: row.organization.type,
        lifeAreaId: row.lifeAreaId,
        goalId: row.goalId,
        goalTitle: row.goal?.title ?? null,
        coachId: row.coachId,
        coachName: row.coach?.name ?? null,
        title: row.title,
        notes: row.notes,
        parentHabitId: row.parentHabitId,
        status,
        note,
        currentStreak: streak.currentStreak,
        ...toFrequency(row.frequencyType, row.frequencyConfig),
      };

      const groupKey = row.lifeArea.key ?? row.lifeArea.id;
      const existing = groupMap.get(groupKey);
      if (existing) {
        groupMap.set(groupKey, {
          lifeArea: existing.lifeArea,
          completedCount: existing.completedCount + (isCompleted ? 1 : 0),
          scheduledCount: existing.scheduledCount + 1,
          habits: [...existing.habits, item],
        });
      } else {
        groupMap.set(groupKey, {
          lifeArea: { ...row.lifeArea },
          completedCount: isCompleted ? 1 : 0,
          scheduledCount: 1,
          habits: [item],
        });
      }
    }

    const groups = [...groupMap.values()].sort(
      (a, b) => a.lifeArea.sortOrder - b.lifeArea.sortOrder,
    );

    return {
      date: targetDate,
      totalCompleted,
      totalScheduled: scheduledRows.length,
      groups,
    };
  }

  async upsertCheckIn(
    user: User,
    habitId: string,
    date: IsoDateString,
    input: CheckInUpsertRequest,
  ): Promise<CheckInResponse> {
    requireOrganizationId(user);
    const today = this.todayFor(user);

    if (date > today) {
      throw new BadRequestException(
        'Cannot record a check-in for a future date',
      );
    }

    const habit = await this.prisma.withMemberCrossOrgContext(user, (tx) =>
      tx.habit.findFirst({
        where: { id: habitId, userId: user.id },
        select: {
          id: true,
          organizationId: true,
          isArchived: true,
          coachId: true,
          parentHabitId: true,
          frequencyType: true,
          frequencyConfig: true,
        },
      }),
    );
    if (!habit) {
      throw new NotFoundException('Habit not found');
    }
    if (habit.isArchived) {
      throw new BadRequestException(
        'Cannot record check-ins on an archived habit',
      );
    }

    const targetOrganizationId = habit.organizationId;
    const tenantUser: User = {
      ...user,
      organizationId: targetOrganizationId,
      role: 'MEMBER',
    };

    const saved = await this.prisma.withTenantContext(
      tenantUser,
      async (tx) => {
        const checkInDate = toUtcMidnight(date);
        const checkIn = {
          organizationId: targetOrganizationId,
          userId: user.id,
          habit,
          date,
          today,
          timezone: user.timezone || 'UTC',
          status: input.status,
        };
        // Saved together with its points, one check-in of a member at a time
        await this.points.lock(tx, checkIn);

        if (input.status === null) {
          await tx.habitCheckIn.deleteMany({
            where: {
              organizationId: targetOrganizationId,
              userId: user.id,
              habitId,
              checkInDate,
            },
          });
          await this.points.applyCheckIn(tx, checkIn);
          return null;
        }

        const row = await tx.habitCheckIn.upsert({
          where: {
            habitId_checkInDate: {
              habitId,
              checkInDate,
            },
          },
          create: {
            organizationId: targetOrganizationId,
            habitId,
            userId: user.id,
            checkInDate,
            status: input.status,
            note: input.note ?? null,
          },
          update: {
            status: input.status,
            ...(input.note !== undefined ? { note: input.note } : {}),
          },
        });
        await this.points.applyCheckIn(tx, checkIn);
        return row;
      },
    );

    await this.notifyCheckInChanged(tenantUser, habitId);

    if (saved === null) {
      return {
        id: null,
        habitId,
        checkInDate: date,
        status: null,
        note: null,
        recordedAt: null,
        updatedAt: null,
      };
    }

    this.logger.log(
      `Check-in ${saved.status} recorded for habit ${habitId} on ${date}`,
    );

    return {
      id: saved.id,
      habitId: saved.habitId,
      checkInDate: fromDbDate(saved.checkInDate),
      status: saved.status,
      note: saved.note,
      recordedAt: saved.recordedAt,
      updatedAt: saved.updatedAt,
    };
  }

  async getHistory(
    user: User,
    query: HistoryRequest,
  ): Promise<HistoryResponse> {
    const organizationId = requireOrganizationId(user);

    const { habitRows, checkInRows } = await this.prisma.withTenantContext(
      user,
      async (tx) => {
        const habitRows = await tx.habit.findMany({
          where: {
            organizationId,
            userId: user.id,
          },
          select: {
            id: true,
            lifeAreaId: true,
            isArchived: true,
            frequencyType: true,
            frequencyConfig: true,
          },
        });

        const checkInRows = await tx.habitCheckIn.findMany({
          where: {
            organizationId,
            userId: user.id,
            checkInDate: {
              gte: toUtcMidnight(query.from),
              lte: toUtcMidnight(query.to),
            },
          },
          select: {
            habitId: true,
            checkInDate: true,
            status: true,
          },
        });
        return { habitRows, checkInRows };
      },
    );

    const analyticsHabits = habitRows.map(toAnalyticsHabit);
    const completedByDate = new Map<IsoDateString, number>();
    const skippedByDate = new Map<IsoDateString, number>();

    for (const row of checkInRows) {
      const date = fromDbDate(row.checkInDate);
      if (row.status === 'COMPLETED') {
        completedByDate.set(date, (completedByDate.get(date) ?? 0) + 1);
      } else if (row.status === 'SKIPPED') {
        skippedByDate.set(date, (skippedByDate.get(date) ?? 0) + 1);
      }
    }

    const days: HistoryDaySummary[] = [];
    let cursor = query.from;
    while (cursor <= query.to) {
      const completedCount = completedByDate.get(cursor) ?? 0;
      const skippedCount = skippedByDate.get(cursor) ?? 0;
      const activeScheduledCount = analyticsHabits.reduce(
        (count, habit) => count + (isScheduledOn(habit, cursor) ? 1 : 0),
        0,
      );
      const scheduledCount = Math.max(
        activeScheduledCount,
        completedCount + skippedCount,
      );
      const completionRate =
        scheduledCount === 0
          ? 0
          : Math.min(
              100,
              Math.max(0, Math.round((completedCount / scheduledCount) * 100)),
            );

      days.push({
        date: cursor,
        completedCount,
        skippedCount,
        scheduledCount,
        completionRate,
      });

      cursor = addDays(cursor, 1);
    }

    return {
      from: query.from,
      to: query.to,
      days,
    };
  }

  private async notifyCheckInChanged(
    user: User,
    habitId: string,
  ): Promise<void> {
    if (!this.checkInChangedHook) {
      return;
    }
    await this.checkInChangedHook.onCheckInChanged(user, habitId);
  }
}
