import type { IsoDateString } from '@repo/contracts';
import type { AnalyticsCheckIn, AnalyticsHabit } from './analytics.types';
import { calculateOverallStreak, calculateStreak } from './streak-calculator';

const makeHabit = (
  overrides: Partial<AnalyticsHabit> & Pick<AnalyticsHabit, 'frequencyType'>,
): AnalyticsHabit =>
  ({
    id: 'habit-1',
    lifeAreaId: 'area-1',
    isArchived: false,
    frequencyConfig: null,
    ...overrides,
  }) as AnalyticsHabit;

const completed = (
  dates: IsoDateString[],
  habitId = 'habit-1',
): AnalyticsCheckIn[] =>
  dates.map((checkInDate) => ({
    habitId,
    checkInDate,
    status: 'COMPLETED',
  }));

describe('streak-calculator', () => {
  describe('calculateStreak — DAILY', () => {
    const habit = makeHabit({ frequencyType: 'DAILY' });

    it('returns zeros when check-ins are empty', () => {
      expect(calculateStreak(habit, [], '2026-12-14')).toEqual({
        currentStreak: 0,
        bestStreak: 0,
        unit: 'days',
      });
    });

    it('counts consecutive days ending today and tracks bestStreak', () => {
      const checkIns = completed([
        '2026-12-01',
        '2026-12-02',
        '2026-12-03',
        '2026-12-04',
        // gap on Dec 05
        '2026-12-12',
        '2026-12-13',
        '2026-12-14',
      ]);

      expect(calculateStreak(habit, checkIns, '2026-12-14')).toEqual({
        currentStreak: 3,
        bestStreak: 4,
        unit: 'days',
      });
    });

    it('preserves active streak from yesterday when today is not yet completed', () => {
      const checkIns = completed(['2026-12-11', '2026-12-12', '2026-12-13']);
      expect(calculateStreak(habit, checkIns, '2026-12-14')).toEqual({
        currentStreak: 3,
        bestStreak: 3,
        unit: 'days',
      });
    });

    it('resets currentStreak to 0 when both yesterday and today were missed', () => {
      const checkIns = completed(['2026-12-10', '2026-12-11', '2026-12-12']);
      expect(calculateStreak(habit, checkIns, '2026-12-14')).toEqual({
        currentStreak: 0,
        bestStreak: 3,
        unit: 'days',
      });
    });

    it('does not count SKIPPED check-ins and breaks streak on missed/skipped scheduled days', () => {
      const checkIns: AnalyticsCheckIn[] = [
        { habitId: 'habit-1', checkInDate: '2026-12-12', status: 'COMPLETED' },
        { habitId: 'habit-1', checkInDate: '2026-12-13', status: 'SKIPPED' },
        { habitId: 'habit-1', checkInDate: '2026-12-14', status: 'COMPLETED' },
      ];
      expect(calculateStreak(habit, checkIns, '2026-12-14')).toEqual({
        currentStreak: 1,
        bestStreak: 1,
        unit: 'days',
      });
    });

    it('ignores future check-ins and deduplicates duplicate check-in dates', () => {
      const checkIns: AnalyticsCheckIn[] = [
        { habitId: 'habit-1', checkInDate: '2026-12-13', status: 'COMPLETED' },
        { habitId: 'habit-1', checkInDate: '2026-12-14', status: 'COMPLETED' },
        { habitId: 'habit-1', checkInDate: '2026-12-14', status: 'COMPLETED' },
        { habitId: 'habit-1', checkInDate: '2026-12-20', status: 'COMPLETED' },
      ];
      expect(calculateStreak(habit, checkIns, '2026-12-14')).toEqual({
        currentStreak: 2,
        bestStreak: 2,
        unit: 'days',
      });
    });
  });

  describe('calculateStreak — WEEKDAYS & rest days', () => {
    const habit = makeHabit({ frequencyType: 'WEEKDAYS' });

    it('skips unscheduled weekends without breaking or adding to the streak', () => {
      // Dec 11 (Fri), Dec 12-13 (Sat-Sun unscheduled), Dec 14 (Mon)
      const checkIns = completed(['2026-12-11', '2026-12-14']);
      expect(calculateStreak(habit, checkIns, '2026-12-14')).toEqual({
        currentStreak: 2,
        bestStreak: 2,
        unit: 'days',
      });
    });

    it('continues streak when evaluated on a weekend after Friday completion', () => {
      // Dec 10 (Thu), Dec 11 (Fri), today is Dec 13 (Sun)
      const checkIns = completed(['2026-12-10', '2026-12-11']);
      expect(calculateStreak(habit, checkIns, '2026-12-13')).toEqual({
        currentStreak: 2,
        bestStreak: 2,
        unit: 'days',
      });
    });
  });

  describe('calculateStreak — CUSTOM_DAYS', () => {
    // Mon (1), Wed (3), Fri (5)
    const habit = makeHabit({
      frequencyType: 'CUSTOM_DAYS',
      frequencyConfig: { days: [1, 3, 5] },
    });

    it('counts consecutive scheduled days while ignoring unscheduled rest days', () => {
      // Dec 14 (Mon), Dec 16 (Wed), Dec 18 (Fri)
      const checkIns = completed(['2026-12-14', '2026-12-16', '2026-12-18']);
      expect(calculateStreak(habit, checkIns, '2026-12-18')).toEqual({
        currentStreak: 3,
        bestStreak: 3,
        unit: 'days',
      });
    });

    it('evaluates accurately on an unscheduled rest day', () => {
      // Mon Dec 14 + Wed Dec 16 completed; evaluated on Thu Dec 17
      const checkIns = completed(['2026-12-14', '2026-12-16']);
      expect(calculateStreak(habit, checkIns, '2026-12-17')).toEqual({
        currentStreak: 2,
        bestStreak: 2,
        unit: 'days',
      });
    });

    it('breaks streak if a scheduled day is missed', () => {
      // Mon Dec 14 completed, Wed Dec 16 missed, Fri Dec 18 completed
      const checkIns = completed(['2026-12-14', '2026-12-18']);
      expect(calculateStreak(habit, checkIns, '2026-12-18')).toEqual({
        currentStreak: 1,
        bestStreak: 1,
        unit: 'days',
      });
    });
  });

  describe('calculateStreak — X_PER_WEEK', () => {
    const habit = makeHabit({
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: 3 },
    });

    it('counts consecutive qualifying ISO weeks across year boundary', () => {
      // Week 2025-12-22: 3 completions
      // Week 2025-12-29 (spans Dec 29..Jan 4): 3 completions
      // Week 2026-01-05: 3 completions
      const checkIns = completed([
        '2025-12-22',
        '2025-12-24',
        '2025-12-26',
        '2025-12-29',
        '2025-12-31',
        '2026-01-03',
        '2026-01-05',
        '2026-01-07',
        '2026-01-09',
      ]);
      expect(calculateStreak(habit, checkIns, '2026-01-10')).toEqual({
        currentStreak: 3,
        bestStreak: 3,
        unit: 'weeks',
      });
    });

    it('keeps previous completed weeks alive while current ISO week is in progress', () => {
      const checkIns = completed([
        '2025-12-29',
        '2025-12-31',
        '2026-01-02',
        // Current week 2026-01-05 only has 1 so far
        '2026-01-05',
      ]);
      expect(calculateStreak(habit, checkIns, '2026-01-06')).toEqual({
        currentStreak: 1,
        bestStreak: 1,
        unit: 'weeks',
      });
    });

    it('does not spill extra completions from one week to another and tracks bestStreak', () => {
      const checkIns = completed([
        // Week 1 (Nov 30): 3 completions
        '2025-11-30',
        '2025-12-01',
        '2025-12-02',
        // Week 2 (Dec 07): 5 completions (extra do not cover Week 3)
        '2025-12-07',
        '2025-12-08',
        '2025-12-09',
        '2025-12-10',
        '2025-12-11',
        // Week 3 (Dec 15): only 2 completions -> breaks streak
        '2025-12-15',
        '2025-12-16',
        // Week 4 (Dec 22): 3 completions
        '2025-12-22',
        '2025-12-24',
        '2025-12-26',
      ]);
      expect(calculateStreak(habit, checkIns, '2025-12-28')).toEqual({
        currentStreak: 1,
        bestStreak: 2,
        unit: 'weeks',
      });
    });
  });

  describe('archived habits', () => {
    it('returns currentStreak = 0 and preserves historical bestStreak', () => {
      const archivedDaily = makeHabit({
        isArchived: true,
        frequencyType: 'DAILY',
      });
      const checkIns = completed([
        '2026-12-10',
        '2026-12-11',
        '2026-12-12',
        '2026-12-14',
      ]);
      expect(calculateStreak(archivedDaily, checkIns, '2026-12-14')).toEqual({
        currentStreak: 0,
        bestStreak: 3,
        unit: 'days',
      });

      const archivedWeekly = makeHabit({
        isArchived: true,
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 2 },
      });
      const weeklyCheckIns = completed([
        '2026-12-07',
        '2026-12-08',
        '2026-12-14',
        '2026-12-15',
      ]);
      expect(
        calculateStreak(archivedWeekly, weeklyCheckIns, '2026-12-15'),
      ).toEqual({
        currentStreak: 0,
        bestStreak: 2,
        unit: 'weeks',
      });
    });
  });

  describe('calculateOverallStreak', () => {
    it('returns zeros when no active habits or check-ins exist', () => {
      expect(calculateOverallStreak([], [], '2026-12-14')).toEqual({
        currentStreak: 0,
        bestStreak: 0,
      });
    });

    it('counts consecutive scheduled days with at least one completed active habit', () => {
      const habits: AnalyticsHabit[] = [
        makeHabit({ id: 'h-1', frequencyType: 'WEEKDAYS' }),
        makeHabit({
          id: 'h-archived',
          isArchived: true,
          frequencyType: 'DAILY',
        }),
      ];
      const checkIns: AnalyticsCheckIn[] = [
        // Historical 3-day run Dec 07-09
        ...completed(['2026-12-07', '2026-12-08', '2026-12-09'], 'h-1'),
        // Current 2-day run across Sat/Sun rest days: Fri Dec 11 + Mon Dec 14
        ...completed(['2026-12-11', '2026-12-14'], 'h-1'),
        // Archived habit check-in on Dec 10 should not extend active overall streak
        ...completed(['2026-12-10'], 'h-archived'),
      ];

      expect(calculateOverallStreak(habits, checkIns, '2026-12-14')).toEqual({
        currentStreak: 2,
        bestStreak: 3,
      });
    });
  });
});
