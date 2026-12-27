import type { FrequencyType, Prisma } from '@repo/db';
import type { GoalProgress, IsoDateString } from '@repo/contracts';
import { addDays, isScheduledOn } from '../dashboard';
import type { AnalyticsCheckIn } from '../dashboard/analytics.types';
import { toAnalyticsHabit } from '../habits/habit-mapper';

export interface ProgressHabitInput {
  id: string;
  lifeAreaId: string;
  isArchived: boolean;
  frequencyType: FrequencyType;
  frequencyConfig: Prisma.JsonValue;
  createdAt: Date;
}

export function computeGoalProgress(
  habits: readonly ProgressHabitInput[],
  checkIns: readonly AnalyticsCheckIn[],
  today: IsoDateString,
): GoalProgress {
  const activeHabits = habits.filter((h) => !h.isArchived);
  const completedKeys = new Set<string>();
  const start7d = addDays(today, -6);
  let totalCheckInsLast7Days = 0;

  for (const c of checkIns) {
    if (c.status === 'COMPLETED') {
      completedKeys.add(`${c.habitId}:${c.checkInDate}`);
      if (c.checkInDate >= start7d && c.checkInDate <= today) {
        totalCheckInsLast7Days++;
      }
    }
  }

  let scheduledTodayCount = 0;
  let completedTodayCount = 0;
  let scheduled7d = 0;
  let completed7d = 0;

  for (const habit of activeHabits) {
    const analyticsHabit = toAnalyticsHabit(habit);
    if (isScheduledOn(analyticsHabit, today)) {
      scheduledTodayCount++;
      if (completedKeys.has(`${habit.id}:${today}`)) {
        completedTodayCount++;
      }
    }
    const createdIso = habit.createdAt.toISOString().slice(0, 10);
    for (let offset = 6; offset >= 0; offset--) {
      const date = addDays(today, -offset);
      // Skip days strictly before the habit existed unless a check-in was backfilled
      if (date < createdIso && !completedKeys.has(`${habit.id}:${date}`)) {
        continue;
      }
      if (isScheduledOn(analyticsHabit, date)) {
        scheduled7d++;
        if (completedKeys.has(`${habit.id}:${date}`)) {
          completed7d++;
        }
      }
    }
  }

  const weeklyCompletionRate =
    scheduled7d === 0
      ? 0
      : Math.min(100, Math.round((completed7d / scheduled7d) * 100));

  return {
    linkedHabitsCount: habits.length,
    activeHabitsCount: activeHabits.length,
    completedTodayCount,
    scheduledTodayCount,
    weeklyCompletionRate,
    totalCheckInsLast7Days,
  };
}
