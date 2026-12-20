import type { Frequency, IsoDateString, IsoWeekday } from '@repo/contracts';
import type { AnalyticsHabit } from './analytics.types';

const MS_PER_DAY = 86_400_000;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseUtcDate(date: IsoDateString): Date {
  const match = ISO_DATE_PATTERN.exec(date);
  if (!match) {
    throw new RangeError(`Invalid ISO date string: ${date}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${date}`);
  }
  return parsed;
}

/**
 * Resolves an instant to a local YYYY-MM-DD calendar date in the given IANA timezone.
 */
export function localDateFor(
  instant: Date | string | number,
  ianaTimezone: string,
): IsoDateString {
  const date = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid date instant');
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: ianaTimezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new RangeError(`Unable to format date in timezone: ${ianaTimezone}`);
  }

  return `${year}-${month}-${day}`;
}

/**
 * Adds a whole number of calendar days to a YYYY-MM-DD date.
 */
export function addDays(date: IsoDateString, deltaDays: number): IsoDateString {
  const utc = parseUtcDate(date);
  return new Date(utc.getTime() + deltaDays * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

/**
 * Returns the ISO weekday (1 = Monday .. 7 = Sunday) for a YYYY-MM-DD date.
 */
export function isoWeekdayOf(date: IsoDateString): IsoWeekday {
  const day = parseUtcDate(date).getUTCDay();
  return day === 0 ? 7 : day;
}

/**
 * Returns the Monday (YYYY-MM-DD) of the ISO week containing the given date.
 */
export function isoWeekStartOf(date: IsoDateString): IsoDateString {
  const weekday = isoWeekdayOf(date);
  return addDays(date, -(weekday - 1));
}

/**
 * Evaluates whether a habit frequency is scheduled on a given local date,
 * ignoring archival status (used for both active schedules and historical runs).
 */
export function isFrequencyScheduledOn(
  habit: Frequency,
  localDate: IsoDateString,
): boolean {
  switch (habit.frequencyType) {
    case 'DAILY':
    case 'X_PER_WEEK':
      return true;
    case 'WEEKDAYS':
      return isoWeekdayOf(localDate) <= 5;
    case 'CUSTOM_DAYS':
      return habit.frequencyConfig.days.includes(isoWeekdayOf(localDate));
  }
}

/**
 * Checks whether a habit is active (created and not archived) on a given local date.
 */
export function isHabitActiveOn(
  habit: Partial<
    Pick<AnalyticsHabit, 'isArchived' | 'createdAtDate' | 'archivedAtDate'>
  >,
  localDate: IsoDateString,
): boolean {
  if (habit.createdAtDate && localDate < habit.createdAtDate) {
    return false;
  }
  if (habit.archivedAtDate !== undefined) {
    return localDate < habit.archivedAtDate;
  }
  return !habit.isArchived;
}

/**
 * Checks whether a habit is both active and scheduled on the given local date.
 */
export function isScheduledOn(
  habit: Frequency &
    Partial<
      Pick<AnalyticsHabit, 'isArchived' | 'createdAtDate' | 'archivedAtDate'>
    >,
  localDate: IsoDateString,
): boolean {
  return (
    isHabitActiveOn(habit, localDate) &&
    isFrequencyScheduledOn(habit, localDate)
  );
}
