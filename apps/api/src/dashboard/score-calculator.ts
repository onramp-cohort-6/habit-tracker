import type { IsoDateString } from '@repo/contracts';
import type {
  AnalyticsCheckIn,
  AnalyticsHabit,
  AnalyticsLifeArea,
  WeeklyAreaCompletionResult,
} from './analytics.types';
import { addDays, isScheduledOn } from './schedule';
import { calculateStreak } from './streak-calculator';

const WEEKLY_WINDOW_DAYS = 7;

function trailingWindowDates(today: IsoDateString): IsoDateString[] {
  const dates: IsoDateString[] = [];
  for (let offset = WEEKLY_WINDOW_DAYS - 1; offset >= 0; offset--) {
    dates.push(addDays(today, -offset));
  }
  return dates;
}

/**
 * Computes completed and scheduled occurrences for one active habit over the trailing 7 days.
 */
export function weeklyHabitCompletion(
  habit: AnalyticsHabit,
  checkIns: readonly AnalyticsCheckIn[],
  today: IsoDateString,
): { completedCount: number; scheduledCount: number } {
  if (habit.isArchived) {
    return { completedCount: 0, scheduledCount: 0 };
  }

  const dates = trailingWindowDates(today);
  const windowSet = new Set(dates);
  const completedDates = new Set(
    checkIns
      .filter(
        (c) =>
          c.habitId === habit.id &&
          c.status === 'COMPLETED' &&
          windowSet.has(c.checkInDate),
      )
      .map((c) => c.checkInDate),
  );

  if (habit.frequencyType === 'X_PER_WEEK') {
    const scheduledCount = habit.frequencyConfig.target;
    return {
      completedCount: Math.min(scheduledCount, completedDates.size),
      scheduledCount,
    };
  }

  let scheduledCount = 0;
  let completedCount = 0;
  for (const date of dates) {
    if (isScheduledOn(habit, date)) {
      scheduledCount++;
      if (completedDates.has(date)) {
        completedCount++;
      }
    }
  }

  return {
    completedCount: Math.min(scheduledCount, completedCount),
    scheduledCount,
  };
}

/**
 * Computes trailing 7-day completion percentages per life area, ordered by sortOrder.
 */
export function weeklyAreaCompletion(
  lifeAreas: readonly AnalyticsLifeArea[],
  habits: readonly AnalyticsHabit[],
  checkIns: readonly AnalyticsCheckIn[],
  today: IsoDateString,
): WeeklyAreaCompletionResult[] {
  const sortedAreas = [...lifeAreas].sort((a, b) => a.sortOrder - b.sortOrder);

  return sortedAreas.map((area) => {
    const areaHabits = habits.filter(
      (h) => !h.isArchived && h.lifeAreaId === area.id,
    );

    let completedCount = 0;
    let scheduledCount = 0;
    for (const habit of areaHabits) {
      const counts = weeklyHabitCompletion(habit, checkIns, today);
      completedCount += counts.completedCount;
      scheduledCount += counts.scheduledCount;
    }

    const completionPercent =
      scheduledCount === 0
        ? 0
        : Math.min(
            100,
            Math.max(0, Math.round((completedCount / scheduledCount) * 100)),
          );

    return {
      lifeAreaId: area.id,
      key: area.key,
      name: area.name,
      colorHex: area.colorHex,
      sortOrder: area.sortOrder,
      activeHabitCount: areaHabits.length,
      completedCount,
      scheduledCount,
      completionPercent,
    };
  });
}

/**
 * Computes the overall member score (0..100): 85% equal-weighted active area balance
 * plus 15% active habit streak consistency.
 */
export function overallScore(
  lifeAreas: readonly AnalyticsLifeArea[],
  habits: readonly AnalyticsHabit[],
  checkIns: readonly AnalyticsCheckIn[],
  today: IsoDateString,
): number {
  const activeHabits = habits.filter((h) => !h.isArchived);
  if (activeHabits.length === 0) {
    return 0;
  }

  const activeAreas = weeklyAreaCompletion(
    lifeAreas,
    activeHabits,
    checkIns,
    today,
  ).filter((a) => a.activeHabitCount > 0);

  if (activeAreas.length === 0) {
    return 0;
  }

  const areaBalance =
    activeAreas.reduce((sum, area) => sum + area.completionPercent, 0) /
    activeAreas.length;

  const streakConsistency =
    activeHabits.reduce((sum, habit) => {
      const streak = calculateStreak(habit, checkIns, today);
      const saturation = streak.unit === 'weeks' ? 1 : 7;
      const ratio = Math.min(streak.currentStreak, saturation) / saturation;
      return sum + ratio * 100;
    }, 0) / activeHabits.length;

  return Math.min(
    100,
    Math.max(0, Math.round(areaBalance * 0.85 + streakConsistency * 0.15)),
  );
}
