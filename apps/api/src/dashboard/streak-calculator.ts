import type { Frequency, IsoDateString } from '@repo/contracts';
import type {
  AnalyticsCheckIn,
  AnalyticsHabit,
  OverallStreakResult,
  StreakResult,
} from './analytics.types';
import {
  addDays,
  isFrequencyScheduledOn,
  isoWeekStartOf,
  isScheduledOn,
} from './schedule';

function collectCompletedDates(
  habitId: string,
  checkIns: readonly AnalyticsCheckIn[],
  today: IsoDateString,
): IsoDateString[] {
  const unique = new Set<IsoDateString>();
  for (const checkIn of checkIns) {
    if (
      checkIn.habitId === habitId &&
      checkIn.status === 'COMPLETED' &&
      checkIn.checkInDate <= today
    ) {
      unique.add(checkIn.checkInDate);
    }
  }
  return [...unique].sort();
}

function hasScheduledGapBetween(
  habit: Frequency,
  prevDate: IsoDateString,
  currDate: IsoDateString,
): boolean {
  let cursor = addDays(prevDate, 1);
  // Every valid frequency schedules at least one day per 7-day cycle
  for (let steps = 0; steps < 7 && cursor < currDate; steps++) {
    if (isFrequencyScheduledOn(habit, cursor)) {
      return true;
    }
    cursor = addDays(cursor, 1);
  }
  return cursor < currDate;
}

function calculateWeeklyStreak(
  habit: Extract<AnalyticsHabit, { frequencyType: 'X_PER_WEEK' }>,
  completedDates: readonly IsoDateString[],
  today: IsoDateString,
): StreakResult {
  const target = habit.frequencyConfig.target;
  const weekCounts = new Map<IsoDateString, number>();

  for (const date of completedDates) {
    const weekStart = isoWeekStartOf(date);
    weekCounts.set(weekStart, (weekCounts.get(weekStart) ?? 0) + 1);
  }

  const qualifyingWeeks = [...weekCounts.entries()]
    .filter(([, count]) => count >= target)
    .map(([weekStart]) => weekStart)
    .sort();

  let bestStreak = 0;
  let running = 0;
  let prevWeek: IsoDateString | null = null;

  for (const weekStart of qualifyingWeeks) {
    running =
      prevWeek !== null && weekStart === addDays(prevWeek, 7) ? running + 1 : 1;
    if (running > bestStreak) {
      bestStreak = running;
    }
    prevWeek = weekStart;
  }

  if (habit.isArchived || qualifyingWeeks.length === 0) {
    return { currentStreak: 0, bestStreak, unit: 'weeks' };
  }

  const currentWeek = isoWeekStartOf(today);
  const startWeek =
    (weekCounts.get(currentWeek) ?? 0) >= target
      ? currentWeek
      : addDays(currentWeek, -7);

  let currentStreak = 0;
  let cursor = startWeek;
  while ((weekCounts.get(cursor) ?? 0) >= target) {
    currentStreak++;
    cursor = addDays(cursor, -7);
  }

  return { currentStreak, bestStreak, unit: 'weeks' };
}

function calculateDayStreak(
  habit: Exclude<AnalyticsHabit, { frequencyType: 'X_PER_WEEK' }>,
  completedDates: readonly IsoDateString[],
  today: IsoDateString,
): StreakResult {
  if (completedDates.length === 0) {
    return { currentStreak: 0, bestStreak: 0, unit: 'days' };
  }

  const completedSet = new Set(completedDates);
  let bestStreak = 0;
  let running = 0;
  let prevCompleted: IsoDateString | null = null;

  for (const date of completedDates) {
    if (!isFrequencyScheduledOn(habit, date)) {
      continue;
    }
    running =
      prevCompleted !== null &&
      !hasScheduledGapBetween(habit, prevCompleted, date)
        ? running + 1
        : 1;
    if (running > bestStreak) {
      bestStreak = running;
    }
    prevCompleted = date;
  }

  if (habit.isArchived) {
    return { currentStreak: 0, bestStreak, unit: 'days' };
  }

  const earliest = completedDates[0]!;
  let currentStreak = 0;
  let cursor: IsoDateString = today;

  if (isFrequencyScheduledOn(habit, today)) {
    if (completedSet.has(today)) {
      currentStreak = 1;
    }
    cursor = addDays(today, -1);
  } else {
    cursor = addDays(today, -1);
  }

  while (cursor >= earliest) {
    if (isFrequencyScheduledOn(habit, cursor)) {
      if (!completedSet.has(cursor)) {
        break;
      }
      currentStreak++;
    }
    cursor = addDays(cursor, -1);
  }

  return { currentStreak, bestStreak, unit: 'days' };
}

/**
 * Calculates current and best streaks for a habit as of `today`.
 */
export function calculateStreak(
  habit: AnalyticsHabit,
  checkIns: readonly AnalyticsCheckIn[],
  today: IsoDateString,
): StreakResult {
  const completedDates = collectCompletedDates(habit.id, checkIns, today);

  if (habit.frequencyType === 'X_PER_WEEK') {
    return calculateWeeklyStreak(habit, completedDates, today);
  }
  return calculateDayStreak(habit, completedDates, today);
}

/**
 * Calculates overall consecutive scheduled days with at least one active habit completed.
 */
export function calculateOverallStreak(
  habits: readonly AnalyticsHabit[],
  checkIns: readonly AnalyticsCheckIn[],
  today: IsoDateString,
): OverallStreakResult {
  const activeHabits = habits.filter((h) => !h.isArchived);
  if (activeHabits.length === 0) {
    return { currentStreak: 0, bestStreak: 0 };
  }

  const activeIds = new Set(activeHabits.map((h) => h.id));
  const completedDates = [
    ...new Set(
      checkIns
        .filter(
          (c) =>
            activeIds.has(c.habitId) &&
            c.status === 'COMPLETED' &&
            c.checkInDate <= today,
        )
        .map((c) => c.checkInDate),
    ),
  ].sort();

  if (completedDates.length === 0) {
    return { currentStreak: 0, bestStreak: 0 };
  }

  const completedSet = new Set(completedDates);
  const earliest = completedDates[0]!;
  const isAnyHabitScheduled = (date: IsoDateString): boolean =>
    activeHabits.some((h) => isScheduledOn(h, date));

  let bestStreak = 0;
  let running = 0;
  let cursor = earliest;

  while (cursor <= today) {
    if (isAnyHabitScheduled(cursor)) {
      running = completedSet.has(cursor) ? running + 1 : 0;
      if (running > bestStreak) {
        bestStreak = running;
      }
    }
    cursor = addDays(cursor, 1);
  }

  let currentStreak = 0;
  let backCursor = today;

  if (isAnyHabitScheduled(today)) {
    if (completedSet.has(today)) {
      currentStreak = 1;
    }
    backCursor = addDays(today, -1);
  } else {
    backCursor = addDays(today, -1);
  }

  while (backCursor >= earliest) {
    if (isAnyHabitScheduled(backCursor)) {
      if (!completedSet.has(backCursor)) {
        break;
      }
      currentStreak++;
    }
    backCursor = addDays(backCursor, -1);
  }

  return { currentStreak, bestStreak };
}
