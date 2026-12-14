import type {
  HeatmapCell,
  HeatmapIntensityLevel,
  IsoDateString,
} from '@repo/contracts';
import type { AnalyticsCheckIn, AnalyticsHabit } from './analytics.types';
import { addDays, isScheduledOn } from './schedule';

/**
 * Maps daily completed/scheduled counts into heatmap intensity levels 0..4.
 */
export function intensityLevelFor(
  completedCount: number,
  scheduledCount: number,
): HeatmapIntensityLevel {
  if (completedCount <= 0) {
    return 0;
  }
  if (scheduledCount <= 0) {
    return 4;
  }

  const ratio = completedCount / scheduledCount;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio < 1) return 3;
  return 4;
}

/**
 * Builds a chronological heatmap of `days` cells ending on `today` (default 30 days).
 */
export function heatmap30(
  habits: readonly AnalyticsHabit[],
  checkIns: readonly AnalyticsCheckIn[],
  today: IsoDateString,
  days = 30,
): HeatmapCell[] {
  const completedByDate = new Map<IsoDateString, Set<string>>();
  for (const checkIn of checkIns) {
    if (checkIn.status !== 'COMPLETED' || checkIn.checkInDate > today) {
      continue;
    }
    const existing = completedByDate.get(checkIn.checkInDate);
    if (existing) {
      existing.add(checkIn.habitId);
    } else {
      completedByDate.set(checkIn.checkInDate, new Set([checkIn.habitId]));
    }
  }

  const cells: HeatmapCell[] = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = addDays(today, -offset);
    const completedCount = completedByDate.get(date)?.size ?? 0;
    const activeScheduledCount = habits.reduce(
      (count, habit) => count + (isScheduledOn(habit, date) ? 1 : 0),
      0,
    );
    // Preserve historical completed check-ins for archived habits without inflating uncompleted days
    const scheduledCount = Math.max(activeScheduledCount, completedCount);

    cells.push({
      date,
      completedCount,
      scheduledCount,
      intensityLevel: intensityLevelFor(completedCount, scheduledCount),
    });
  }

  return cells;
}
