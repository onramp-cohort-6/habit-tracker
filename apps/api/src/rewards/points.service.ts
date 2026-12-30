import { Injectable } from '@nestjs/common';
import type { Habit, PointReason, Prisma } from '@repo/db';
import type { CheckInStatus, IsoDateString } from '@repo/contracts';
import { addDays, isoWeekStartOf, localDateFor } from '../dashboard';
import { fromDbDate, toFrequency, toUtcMidnight } from '../habits/habit-mapper';
import {
  COMEBACK_EVERY_DAYS,
  COMEBACK_LOOKBACK_DAYS,
  COMEBACK_POINTS,
  FULL_WEEK_POINTS,
  checkInPoints,
  isBackAfterBreak,
  isFullWeek,
} from './point-rules';

export interface PointOwner {
  readonly organizationId: string;
  readonly userId: string;
}

export interface CheckInForPoints extends PointOwner {
  readonly habit: Pick<
    Habit,
    'id' | 'coachId' | 'parentHabitId' | 'frequencyType' | 'frequencyConfig'
  >;
  readonly date: IsoDateString;
  readonly today: IsoDateString;
  readonly timezone: string;
  /** Null when the check-in was removed. */
  readonly status: CheckInStatus | null;
}

/**
 * Keeps the points of a member in one company. Points are never changed or
 * deleted: every change is a new line, and the balance is their sum.
 *
 * Every method runs in the caller's transaction, as the member: the database
 * shows point lines to nobody else.
 */
@Injectable()
export class PointsService {
  /**
   * Lets one transaction at a time change this member's points. Take it before
   * reading anything the new line depends on.
   */
  async lock(
    tx: Prisma.TransactionClient,
    { organizationId, userId }: PointOwner,
  ): Promise<void> {
    const key = `points:${organizationId}:${userId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  async balance(
    tx: Prisma.TransactionClient,
    { organizationId, userId }: PointOwner,
  ): Promise<number> {
    const { _sum } = await tx.pointEntry.aggregate({
      where: { organizationId, userId },
      _sum: { amount: true },
    });
    return _sum.amount ?? 0;
  }

  /**
   * Brings the points in line with a check-in that was just saved. Only habits
   * given by a coach earn, and only for today and yesterday. An older day can
   * lose points when it is unticked, but not earn any.
   */
  async applyCheckIn(
    tx: Prisma.TransactionClient,
    checkIn: CheckInForPoints,
  ): Promise<void> {
    if (checkIn.habit.coachId === null) return;
    await this.applyHabit(tx, checkIn);
    await this.applyFullWeek(tx, checkIn);
    await this.applyComeback(tx, checkIn);
  }

  private async applyHabit(
    tx: Prisma.TransactionClient,
    checkIn: CheckInForPoints,
  ): Promise<void> {
    const { habit, date } = checkIn;
    const earned = await this.earned(tx, checkIn, 'HABIT', date, habit.id);
    let right = isFinished(checkIn) ? checkInPoints('FULL', 100) : 0;
    // An easier version replaces its habit. The same day must not pay twice.
    if (
      right > 0 &&
      habit.parentHabitId !== null &&
      (await this.earned(tx, checkIn, 'HABIT', date, habit.parentHabitId)) > 0
    ) {
      right = 0;
    }
    const target = canEarn(checkIn) ? right : Math.min(earned, right);
    await this.addLine(tx, checkIn, 'HABIT', date, target - earned, habit.id);
  }

  private async applyFullWeek(
    tx: Prisma.TransactionClient,
    checkIn: CheckInForPoints,
  ): Promise<void> {
    const { organizationId, userId, date, timezone } = checkIn;
    const weekStart = isoWeekStartOf(date);
    const earned = await this.earned(tx, checkIn, 'FULL_WEEK', weekStart);
    if (!canStillChange(checkIn, earned)) return;

    const week = {
      gte: toUtcMidnight(weekStart),
      lte: toUtcMidnight(addDays(weekStart, 6)),
    };
    const habits = await tx.habit.findMany({
      where: {
        organizationId,
        userId,
        coachId: { not: null },
        isArchived: false,
      },
      select: {
        id: true,
        frequencyType: true,
        frequencyConfig: true,
        createdAt: true,
      },
    });
    const habitId = { in: habits.map((habit) => habit.id) };
    const finished = await tx.habitCheckIn.findMany({
      where: {
        organizationId,
        userId,
        habitId,
        status: 'COMPLETED',
        checkInDate: week,
      },
      select: { habitId: true, checkInDate: true },
    });
    // A day filled in too late earned nothing, so it does not help the week
    const paid = await tx.pointEntry.groupBy({
      by: ['habitId', 'date'],
      where: { organizationId, userId, reason: 'HABIT', habitId, date: week },
      _sum: { amount: true },
    });
    const paidDays = new Set(
      paid
        .filter((line) => (line._sum.amount ?? 0) > 0)
        .map((line) => `${line.habitId}:${fromDbDate(line.date)}`),
    );
    const finishedDates = new Map<string, Set<IsoDateString>>();
    for (const row of finished) {
      const day = fromDbDate(row.checkInDate);
      if (!paidDays.has(`${row.habitId}:${day}`)) continue;
      const days = finishedDates.get(row.habitId) ?? new Set<IsoDateString>();
      finishedDates.set(row.habitId, days.add(day));
    }

    const isFull = isFullWeek(
      habits.map((habit) => ({
        id: habit.id,
        frequency: toFrequency(habit.frequencyType, habit.frequencyConfig),
        createdOn: localDateFor(habit.createdAt, timezone),
      })),
      finishedDates,
      weekStart,
    );
    await this.applyBonus(
      tx,
      checkIn,
      'FULL_WEEK',
      weekStart,
      earned,
      isFull ? FULL_WEEK_POINTS : 0,
    );
  }

  private async applyComeback(
    tx: Prisma.TransactionClient,
    checkIn: CheckInForPoints,
  ): Promise<void> {
    const { organizationId, userId, habit, date, today } = checkIn;
    const earned = await this.earned(tx, checkIn, 'COMEBACK', date);
    if (!canStillChange(checkIn, earned)) return;

    let isBack: boolean;
    if (isFinished(checkIn)) {
      const nearby = await tx.pointEntry.aggregate({
        where: {
          organizationId,
          userId,
          reason: 'COMEBACK',
          date: {
            gt: toUtcMidnight(addDays(date, -COMEBACK_EVERY_DAYS)),
            lt: toUtcMidnight(addDays(date, COMEBACK_EVERY_DAYS)),
          },
        },
        _sum: { amount: true },
      });
      if ((nearby._sum.amount ?? 0) > 0) return;
      const finished = await tx.habitCheckIn.findMany({
        where: {
          organizationId,
          userId,
          habitId: habit.id,
          status: 'COMPLETED',
          checkInDate: {
            gte: toUtcMidnight(addDays(date, -COMEBACK_LOOKBACK_DAYS)),
            lt: toUtcMidnight(date),
          },
        },
        select: { checkInDate: true },
      });
      isBack = isBackAfterBreak(
        toFrequency(habit.frequencyType, habit.frequencyConfig),
        new Set(finished.map((row) => fromDbDate(row.checkInDate))),
        date,
        today,
      );
    } else {
      // Unticked. The bonus stays while another company habit is done that day
      isBack =
        (await tx.habitCheckIn.count({
          where: {
            organizationId,
            userId,
            status: 'COMPLETED',
            checkInDate: toUtcMidnight(date),
            habit: { coachId: { not: null } },
          },
        })) > 0;
    }
    await this.applyBonus(
      tx,
      checkIn,
      'COMEBACK',
      date,
      earned,
      isBack ? COMEBACK_POINTS : 0,
    );
  }

  /** A finished habit never takes a bonus away, and an unticked one never gives. */
  private async applyBonus(
    tx: Prisma.TransactionClient,
    checkIn: CheckInForPoints,
    reason: PointReason,
    date: IsoDateString,
    earned: number,
    right: number,
  ): Promise<void> {
    const target = isFinished(checkIn)
      ? Math.max(earned, right)
      : Math.min(earned, right);
    await this.addLine(tx, checkIn, reason, date, target - earned);
  }

  private async earned(
    tx: Prisma.TransactionClient,
    { organizationId, userId }: PointOwner,
    reason: PointReason,
    date: IsoDateString,
    habitId: string | null = null,
  ): Promise<number> {
    const { _sum } = await tx.pointEntry.aggregate({
      where: {
        organizationId,
        userId,
        reason,
        habitId,
        date: toUtcMidnight(date),
      },
      _sum: { amount: true },
    });
    return _sum.amount ?? 0;
  }

  private async addLine(
    tx: Prisma.TransactionClient,
    { organizationId, userId }: PointOwner,
    reason: PointReason,
    date: IsoDateString,
    amount: number,
    habitId: string | null = null,
  ): Promise<void> {
    if (amount === 0) return;
    await tx.pointEntry.create({
      data: {
        organizationId,
        userId,
        reason,
        date: toUtcMidnight(date),
        amount,
        habitId,
      },
    });
  }
}

function isFinished(checkIn: CheckInForPoints): boolean {
  return checkIn.status === 'COMPLETED';
}

function canEarn({ date, today }: CheckInForPoints): boolean {
  return date >= addDays(today, -1);
}

/** Saves the work when a bonus can neither come nor go. */
function canStillChange(checkIn: CheckInForPoints, earned: number): boolean {
  return isFinished(checkIn) ? earned === 0 && canEarn(checkIn) : earned > 0;
}
