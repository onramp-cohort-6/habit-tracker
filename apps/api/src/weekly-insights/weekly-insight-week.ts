import { isoWeekStartOf } from '../dashboard/schedule';

/** The UTC Monday date also identifies ISO weeks across year boundaries. */
export function weeklyInsightWeek(now: Date): string {
  return isoWeekStartOf(now.toISOString().slice(0, 10));
}

export function weeklyInsightKey(
  organizationId: string,
  userId: string,
  weekStartDate: string,
): string {
  return `weekly-insight-${organizationId}-${userId}-${weekStartDate}`;
}
