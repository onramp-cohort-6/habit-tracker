import type { Frequency, IsoDateString } from '@repo/contracts';
import { addDays, isFrequencyScheduledOn } from '../dashboard';

export const FULL_WEEK_POINTS = 25;
export const COMEBACK_POINTS = 15;
export const COMEBACK_EVERY_DAYS = 14;
/** How far back a break is looked for. */
export const COMEBACK_LOOKBACK_DAYS = 60;

export type HabitSize = 'FULL' | 'SMALL' | 'TINY';

const POINTS_BY_SIZE: Readonly<Record<HabitSize, number>> = {
  FULL: 5,
  SMALL: 3,
  TINY: 1,
};

/** Points of one check-in. A part earns its percent of 5, from 1 to 4. */
export function checkInPoints(size: HabitSize, percent: number): number {
  if (percent <= 0) return 0;
  if (percent >= 100) return POINTS_BY_SIZE[size];
  const part = Math.round((percent / 100) * POINTS_BY_SIZE.FULL);
  return Math.min(4, Math.max(1, part));
}

export interface WeekHabit {
  readonly id: string;
  readonly frequency: Frequency;
  readonly createdOn: IsoDateString;
}

/**
 * True when every company habit was finished on all its days of the week.
 * Only habits the member had since Monday count, so a habit given on Saturday
 * neither wins the week nor spoils it.
 */
export function isFullWeek(
  habits: readonly WeekHabit[],
  finishedDates: ReadonlyMap<string, ReadonlySet<IsoDateString>>,
  weekStart: IsoDateString,
): boolean {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const counted = habits.filter((habit) => habit.createdOn <= weekStart);
  return (
    counted.length > 0 &&
    counted.every(({ id, frequency }) => {
      const finished = finishedDates.get(id) ?? new Set<IsoDateString>();
      if (frequency.frequencyType === 'X_PER_WEEK') {
        return (
          days.filter((day) => finished.has(day)).length >=
          frequency.frequencyConfig.target
        );
      }
      return days
        .filter((day) => isFrequencyScheduledOn(frequency, day))
        .every((day) => finished.has(day));
    })
  );
}

/**
 * True when `date` is the first finished day after a break: the planned days
 * right before it were missed, and the habit was finished some time earlier.
 * Yesterday can still be ticked, so missing only yesterday is not a break yet.
 */
export function isBackAfterBreak(
  frequency: Frequency,
  finishedDates: ReadonlySet<IsoDateString>,
  date: IsoDateString,
  today: IsoDateString,
): boolean {
  const last = [...finishedDates]
    .filter((day) => day < date)
    .sort()
    .at(-1);
  if (last === undefined) return false;

  // "3 times a week" has no fixed days: a whole week without it is a break
  if (frequency.frequencyType === 'X_PER_WEEK') return last < addDays(date, -7);

  const yesterday = addDays(today, -1);
  for (let day = addDays(last, 1); day < date; day = addDays(day, 1)) {
    if (day < yesterday && isFrequencyScheduledOn(frequency, day)) return true;
  }
  return false;
}
