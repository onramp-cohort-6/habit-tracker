import type {
  AnalyticsCheckIn,
  AnalyticsHabit,
} from '../dashboard/analytics.types';
import {
  DISMISS_COOLDOWN_MS,
  evaluateHabitForAdjustment,
  habitAdjustmentIdempotencyKey,
} from './adjustment-evaluator';

describe('adjustment-evaluator', () => {
  const TODAY = '2026-12-22'; // Tuesday
  const NOW = new Date('2026-12-22T12:00:00.000Z');
  const HABIT_ID = '11111111-1111-4111-8111-111111111111';

  const makeHabit = (overrides: Partial<AnalyticsHabit> = {}): AnalyticsHabit =>
    ({
      id: HABIT_ID,
      lifeAreaId: '22222222-2222-4222-8222-222222222222',
      isArchived: false,
      frequencyType: 'DAILY',
      createdAtDate: '2026-12-01',
      ...overrides,
    }) as AnalyticsHabit;

  const makeCheckIn = (
    checkInDate: string,
    status: 'COMPLETED' | 'SKIPPED' = 'COMPLETED',
  ): AnalyticsCheckIn => ({
    habitId: HABIT_ID,
    checkInDate,
    status,
  });

  it('qualifies a DAILY habit with >= 3 missed scheduled days in the trailing 7 days', () => {
    // Trailing 7 days: 2026-12-16 .. 2026-12-22
    const checkIns = [
      makeCheckIn('2026-12-16'),
      makeCheckIn('2026-12-17'),
      makeCheckIn('2026-12-18'),
      makeCheckIn('2026-12-19'),
      // 12-20, 12-21, 12-22 missed (3 misses)
    ];

    const result = evaluateHabitForAdjustment({
      habit: makeHabit(),
      checkIns,
      existingAdjustments: [],
      today: TODAY,
      now: NOW,
    });

    expect(result).toEqual({
      qualifies: true,
      reason: 'missed_last_7_days',
      missedIn7Days: 3,
      scheduledIn7Days: 7,
      completionRate14Days: 29,
      missCountWindow: 3,
      missRate: 43,
    });
  });

  it('does not qualify a DAILY habit with only 2 misses in 7 days and >= 40% completion over 14 days', () => {
    // 14 days: 2026-12-09 .. 2026-12-22
    // Complete 5 in last 7 days + 5 in prev 7 days = 10/14 = 71%
    const checkIns = [
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ].map((date) => makeCheckIn(date));

    const result = evaluateHabitForAdjustment({
      habit: makeHabit(),
      checkIns,
      existingAdjustments: [],
      today: TODAY,
      now: NOW,
    });

    expect(result).toEqual({
      qualifies: false,
      reason: 'on_track',
      missedIn7Days: 2,
      scheduledIn7Days: 7,
      completionRate14Days: 71,
      missCountWindow: 0,
      missRate: 0,
    });
  });

  it('treats SKIPPED check-ins as missed rather than completed', () => {
    const checkIns = [
      makeCheckIn('2026-12-16'),
      makeCheckIn('2026-12-17'),
      makeCheckIn('2026-12-18'),
      makeCheckIn('2026-12-19'),
      makeCheckIn('2026-12-20', 'SKIPPED'),
      makeCheckIn('2026-12-21', 'SKIPPED'),
      makeCheckIn('2026-12-22', 'SKIPPED'),
    ];

    const result = evaluateHabitForAdjustment({
      habit: makeHabit(),
      checkIns,
      existingAdjustments: [],
      today: TODAY,
      now: NOW,
    });

    expect(result.qualifies).toBe(true);
    expect(result.reason).toBe('missed_last_7_days');
    expect(result.missedIn7Days).toBe(3);
    expect(result.missRate).toBe(43);
  });

  it('qualifies via < 40% completion over 14 days even when trailing 7-day misses < 3', () => {
    // CUSTOM_DAYS Mon(1) & Wed(3): 2026-12-09 (Wed), 12-14 (Mon), 12-16 (Wed), 12-21 (Mon) -> 4 scheduled in 14d, 2 in 7d
    const habit = makeHabit({
      frequencyType: 'CUSTOM_DAYS',
      frequencyConfig: { days: [1, 3] },
    });
    const checkIns = [makeCheckIn('2026-12-09')]; // 1/4 = 25% over 14d; 2 misses in 7d

    const result = evaluateHabitForAdjustment({
      habit,
      checkIns,
      existingAdjustments: [],
      today: TODAY,
      now: NOW,
    });

    expect(result).toEqual({
      qualifies: true,
      reason: 'low_14_day_completion',
      missedIn7Days: 2,
      scheduledIn7Days: 2,
      completionRate14Days: 25,
      missCountWindow: 3,
      missRate: 75,
    });
  });

  it('does not qualify when 14-day completion is exactly 40%', () => {
    // WEEKDAYS with createdAtDate = 2026-12-16 (5 weekdays? Let's use CUSTOM_DAYS with 5 scheduled days in 14d)
    // Mon/Wed/Fri? Better: Mon(1), Tue(2), Wed(3) starting 2026-12-14 -> 12-14, 12-15, 12-16, 12-21, 12-22 = 5 scheduled days
    // Complete 2/5 = 40%, misses in 7d (12-16, 12-21, 12-22): complete 12-16, 12-21 -> 1 miss in 7d!
    const habit = makeHabit({
      frequencyType: 'CUSTOM_DAYS',
      frequencyConfig: { days: [1, 2, 3] },
      createdAtDate: '2026-12-14',
    });
    const checkIns = [makeCheckIn('2026-12-16'), makeCheckIn('2026-12-21')];

    const result = evaluateHabitForAdjustment({
      habit,
      checkIns,
      existingAdjustments: [],
      today: TODAY,
      now: NOW,
    });

    expect(result.qualifies).toBe(false);
    expect(result.reason).toBe('on_track');
    expect(result.completionRate14Days).toBe(40);
    expect(result.missedIn7Days).toBe(1);
  });

  it('evaluates X_PER_WEEK habits using weekly target quotas', () => {
    const habit = makeHabit({
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: 4 },
    });
    // Completed 1 in trailing 7d -> 3 missed out of 4
    const checkIns = [
      makeCheckIn('2026-12-10'),
      makeCheckIn('2026-12-11'),
      makeCheckIn('2026-12-12'),
      makeCheckIn('2026-12-13'),
      makeCheckIn('2026-12-18'),
    ];

    const result = evaluateHabitForAdjustment({
      habit,
      checkIns,
      existingAdjustments: [],
      today: TODAY,
      now: NOW,
    });

    expect(result.qualifies).toBe(true);
    expect(result.reason).toBe('missed_last_7_days');
    expect(result.scheduledIn7Days).toBe(4);
    expect(result.missedIn7Days).toBe(3);
    expect(result.missRate).toBe(75);
  });

  it('does not trigger on a brand-new habit created today', () => {
    const resultDaily = evaluateHabitForAdjustment({
      habit: makeHabit({ createdAtDate: TODAY }),
      checkIns: [],
      existingAdjustments: [],
      today: TODAY,
      now: NOW,
    });
    expect(resultDaily.qualifies).toBe(false);

    const resultWeekly = evaluateHabitForAdjustment({
      habit: makeHabit({
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 5 },
        createdAtDate: '2026-12-19', // only 4 days old
      }),
      checkIns: [],
      existingAdjustments: [],
      today: TODAY,
      now: NOW,
    });
    expect(resultWeekly.qualifies).toBe(false);
    expect(resultWeekly.scheduledIn7Days).toBe(0);
  });

  it('blocks archived habits', () => {
    const result = evaluateHabitForAdjustment({
      habit: makeHabit({ isArchived: true }),
      checkIns: [],
      existingAdjustments: [],
      today: TODAY,
      now: NOW,
    });

    expect(result.qualifies).toBe(false);
    expect(result.reason).toBe('archived');
  });

  it('blocks habits with an existing PENDING adjustment', () => {
    const result = evaluateHabitForAdjustment({
      habit: makeHabit(),
      checkIns: [],
      existingAdjustments: [{ status: 'PENDING', cooldownUntil: null }],
      today: TODAY,
      now: NOW,
    });

    expect(result.qualifies).toBe(false);
    expect(result.reason).toBe('pending_adjustment');
  });

  it('blocks habits with an active dismissal cooldown (14 days)', () => {
    const result = evaluateHabitForAdjustment({
      habit: makeHabit(),
      checkIns: [],
      existingAdjustments: [
        {
          status: 'DISMISSED',
          cooldownUntil: new Date(NOW.getTime() + 1000),
        },
      ],
      today: TODAY,
      now: NOW,
    });

    expect(result.qualifies).toBe(false);
    expect(result.reason).toBe('cooldown_active');
    expect(DISMISS_COOLDOWN_MS).toBe(14 * 86_400_000);
  });

  it('allows re-qualification once the dismissal cooldown has expired', () => {
    const result = evaluateHabitForAdjustment({
      habit: makeHabit(),
      checkIns: [],
      existingAdjustments: [
        {
          status: 'DISMISSED',
          cooldownUntil: NOW,
        },
      ],
      today: TODAY,
      now: NOW,
    });

    expect(result.qualifies).toBe(true);
    expect(result.reason).toBe('missed_last_7_days');
  });

  it('builds a valid non-numeric BullMQ idempotency key from habitId and ISO week', () => {
    const key = habitAdjustmentIdempotencyKey(HABIT_ID, '2026-12-21');
    expect(key).toBe(`habit-adjustment-${HABIT_ID}-2026-12-21`);
    expect(key).toMatch(/^[A-Za-z0-9_-]{1,200}$/);
    expect(key).not.toMatch(/^\d+$/);
  });
});
