import type { AdjustmentStatus, IsoDateString } from '@repo/contracts';
import type {
  AnalyticsCheckIn,
  AnalyticsHabit,
} from '../dashboard/analytics.types';
import { addDays, isScheduledOn } from '../dashboard/schedule';

export const SEVEN_DAY_MISS_THRESHOLD = 3;
export const FOURTEEN_DAY_MIN_COMPLETION_PERCENT = 40;
export const DISMISS_COOLDOWN_DAYS = 14;
export const DISMISS_COOLDOWN_MS = DISMISS_COOLDOWN_DAYS * 86_400_000;

export interface AdjustmentHistoryItem {
  status: AdjustmentStatus;
  cooldownUntil: Date | null;
}

export interface EvaluateHabitAdjustmentInput {
  habit: AnalyticsHabit;
  checkIns: readonly AnalyticsCheckIn[];
  existingAdjustments: readonly AdjustmentHistoryItem[];
  today: IsoDateString;
  now: Date;
}

export type AdjustmentEvaluationReason =
  | 'archived'
  | 'pending_adjustment'
  | 'cooldown_active'
  | 'missed_last_7_days'
  | 'low_14_day_completion'
  | 'on_track';

export interface AdjustmentEvaluationResult {
  qualifies: boolean;
  reason: AdjustmentEvaluationReason;
  missedIn7Days: number;
  scheduledIn7Days: number;
  completionRate14Days: number;
  missCountWindow: number;
  missRate: number;
}

function windowDates(today: IsoDateString, days: number): IsoDateString[] {
  const dates: IsoDateString[] = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    dates.push(addDays(today, -offset));
  }
  return dates;
}

function countFixedWindow(
  habit: AnalyticsHabit,
  completedDates: ReadonlySet<IsoDateString>,
  dates: readonly IsoDateString[],
): { scheduled: number; completed: number } {
  let scheduled = 0;
  let completed = 0;
  for (const date of dates) {
    if (isScheduledOn(habit, date)) {
      scheduled++;
      if (completedDates.has(date)) {
        completed++;
      }
    }
  }
  return { scheduled, completed: Math.min(scheduled, completed) };
}

function countWeeklyTargetWindow(
  habit: AnalyticsHabit & { frequencyType: 'X_PER_WEEK' },
  completedDates: ReadonlySet<IsoDateString>,
  dates: readonly IsoDateString[],
): { scheduled: number; completed: number } {
  const windowStart = dates[0];
  if (!windowStart) {
    return { scheduled: 0, completed: 0 };
  }
  // Avoid flagging brand-new X_PER_WEEK habits before a full 7-day window has elapsed.
  if (habit.createdAtDate && habit.createdAtDate > windowStart) {
    return { scheduled: 0, completed: 0 };
  }
  const scheduled = habit.frequencyConfig.target;
  let completedInWindow = 0;
  for (const date of dates) {
    if (completedDates.has(date)) {
      completedInWindow++;
    }
  }
  return { scheduled, completed: Math.min(scheduled, completedInWindow) };
}

/**
 * Pure evaluator determining whether a habit qualifies for an AI adjustment suggestion.
 * A habit qualifies when it is active, has no PENDING adjustment, no active 14-day
 * dismissal cooldown, and either >= 3 missed scheduled days in the trailing 7 days or
 * < 40% completion over the trailing 14 days.
 */
export function evaluateHabitForAdjustment(
  input: EvaluateHabitAdjustmentInput,
): AdjustmentEvaluationResult {
  const { habit, checkIns, existingAdjustments, today, now } = input;

  if (habit.isArchived) {
    return {
      qualifies: false,
      reason: 'archived',
      missedIn7Days: 0,
      scheduledIn7Days: 0,
      completionRate14Days: 100,
      missCountWindow: 0,
      missRate: 0,
    };
  }

  if (existingAdjustments.some((adj) => adj.status === 'PENDING')) {
    return {
      qualifies: false,
      reason: 'pending_adjustment',
      missedIn7Days: 0,
      scheduledIn7Days: 0,
      completionRate14Days: 100,
      missCountWindow: 0,
      missRate: 0,
    };
  }

  const hasActiveCooldown = existingAdjustments.some(
    (adj) =>
      adj.status === 'DISMISSED' &&
      adj.cooldownUntil !== null &&
      adj.cooldownUntil.getTime() > now.getTime(),
  );
  if (hasActiveCooldown) {
    return {
      qualifies: false,
      reason: 'cooldown_active',
      missedIn7Days: 0,
      scheduledIn7Days: 0,
      completionRate14Days: 100,
      missCountWindow: 0,
      missRate: 0,
    };
  }

  const dates7 = windowDates(today, 7);
  const dates14 = windowDates(today, 14);
  const window14Set = new Set(dates14);

  const completedDates = new Set(
    checkIns
      .filter(
        (c) =>
          c.habitId === habit.id &&
          c.status === 'COMPLETED' &&
          window14Set.has(c.checkInDate),
      )
      .map((c) => c.checkInDate),
  );

  let window7: { scheduled: number; completed: number };
  let window14: { scheduled: number; completed: number };

  if (habit.frequencyType === 'X_PER_WEEK') {
    const prevDates7 = dates14.slice(0, 7);
    const prevWeek = countWeeklyTargetWindow(habit, completedDates, prevDates7);
    window7 = countWeeklyTargetWindow(habit, completedDates, dates7);
    window14 = {
      scheduled: prevWeek.scheduled + window7.scheduled,
      completed: prevWeek.completed + window7.completed,
    };
  } else {
    window7 = countFixedWindow(habit, completedDates, dates7);
    window14 = countFixedWindow(habit, completedDates, dates14);
  }

  const missedIn7Days = Math.max(0, window7.scheduled - window7.completed);
  const completionRate14Days =
    window14.scheduled === 0
      ? 100
      : Math.round((window14.completed / window14.scheduled) * 100);

  const meets7DayRule = missedIn7Days >= SEVEN_DAY_MISS_THRESHOLD;
  const sevenDaysAgo = dates7[0]!;
  const eligibleFor14DayRule =
    (!habit.createdAtDate || habit.createdAtDate <= sevenDaysAgo) &&
    window14.scheduled > 0;
  const meets14DayRule =
    eligibleFor14DayRule &&
    completionRate14Days < FOURTEEN_DAY_MIN_COMPLETION_PERCENT;

  if (meets7DayRule) {
    const missRate =
      window7.scheduled === 0
        ? 0
        : Math.round((missedIn7Days / window7.scheduled) * 100);
    return {
      qualifies: true,
      reason: 'missed_last_7_days',
      missedIn7Days,
      scheduledIn7Days: window7.scheduled,
      completionRate14Days,
      missCountWindow: missedIn7Days,
      missRate,
    };
  }

  if (meets14DayRule) {
    const missedIn14Days = Math.max(0, window14.scheduled - window14.completed);
    return {
      qualifies: true,
      reason: 'low_14_day_completion',
      missedIn7Days,
      scheduledIn7Days: window7.scheduled,
      completionRate14Days,
      missCountWindow: missedIn14Days,
      missRate: Math.max(0, 100 - completionRate14Days),
    };
  }

  return {
    qualifies: false,
    reason: 'on_track',
    missedIn7Days,
    scheduledIn7Days: window7.scheduled,
    completionRate14Days,
    missCountWindow: 0,
    missRate: 0,
  };
}

/**
 * Idempotency key scoped to one habit and one ISO week (YYYY-MM-DD Monday).
 * Matches AiJobsService rules: 1-200 chars, alphanumeric / hyphen / underscore, non-numeric.
 */
export function habitAdjustmentIdempotencyKey(
  habitId: string,
  isoWeekStart: IsoDateString,
): string {
  return `habit-adjustment-${habitId}-${isoWeekStart}`;
}
