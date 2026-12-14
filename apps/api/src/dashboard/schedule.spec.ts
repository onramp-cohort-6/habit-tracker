import type { AnalyticsHabit } from './analytics.types';
import {
  addDays,
  isFrequencyScheduledOn,
  isHabitActiveOn,
  isScheduledOn,
  isoWeekdayOf,
  isoWeekStartOf,
  localDateFor,
} from './schedule';

describe('schedule', () => {
  describe('localDateFor', () => {
    it('resolves UTC and Asia/Beirut around midnight boundary', () => {
      // 21:30 UTC is 23:30 in Asia/Beirut (UTC+2 in December) -> same day
      const beforeBeirutMidnight = new Date('2026-12-14T21:30:00.000Z');
      expect(localDateFor(beforeBeirutMidnight, 'UTC')).toBe('2026-12-14');
      expect(localDateFor(beforeBeirutMidnight, 'Asia/Beirut')).toBe(
        '2026-12-14',
      );

      // 22:30 UTC is 00:30 next day in Asia/Beirut -> 2026-12-15
      const afterBeirutMidnight = new Date('2026-12-14T22:30:00.000Z');
      expect(localDateFor(afterBeirutMidnight, 'UTC')).toBe('2026-12-14');
      expect(localDateFor(afterBeirutMidnight, 'Asia/Beirut')).toBe(
        '2026-12-15',
      );
    });

    it('resolves negative UTC offsets across midnight', () => {
      // 02:00 UTC on Dec 15 is 21:00 EST (UTC-5) on Dec 14 in America/New_York
      const nyEvening = '2026-12-15T02:00:00.000Z';
      expect(localDateFor(nyEvening, 'UTC')).toBe('2026-12-15');
      expect(localDateFor(nyEvening, 'America/New_York')).toBe('2026-12-14');
    });

    it('handles DST offsets accurately in America/New_York', () => {
      // July: EDT (UTC-4) -> 03:30 UTC is 23:30 previous day
      expect(localDateFor('2026-07-15T03:30:00.000Z', 'America/New_York')).toBe(
        '2026-07-14',
      );
      // July: EDT (UTC-4) -> 04:30 UTC is 00:30 same day
      expect(localDateFor('2026-07-15T04:30:00.000Z', 'America/New_York')).toBe(
        '2026-07-15',
      );
      // December: EST (UTC-5) -> 04:30 UTC is 23:30 previous day
      expect(localDateFor('2026-12-15T04:30:00.000Z', 'America/New_York')).toBe(
        '2026-12-14',
      );
    });

    it('throws RangeError for invalid Date or invalid IANA timezone', () => {
      expect(() => localDateFor('not-a-date', 'UTC')).toThrow(RangeError);
      expect(() => localDateFor(new Date('invalid'), 'UTC')).toThrow(
        RangeError,
      );
      expect(() =>
        localDateFor('2026-12-14T12:00:00.000Z', 'Mars/Olympus_Mons'),
      ).toThrow(RangeError);
    });
  });

  describe('addDays, isoWeekdayOf, and isoWeekStartOf', () => {
    it('adds and subtracts days across leap years and non-leap years', () => {
      expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
      expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
      expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
      expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    });

    it('maps dates to ISO weekdays 1 (Mon) through 7 (Sun)', () => {
      expect(isoWeekdayOf('2026-12-14')).toBe(1); // Monday
      expect(isoWeekdayOf('2026-12-15')).toBe(2); // Tuesday
      expect(isoWeekdayOf('2026-12-16')).toBe(3); // Wednesday
      expect(isoWeekdayOf('2026-12-17')).toBe(4); // Thursday
      expect(isoWeekdayOf('2026-12-18')).toBe(5); // Friday
      expect(isoWeekdayOf('2026-12-19')).toBe(6); // Saturday
      expect(isoWeekdayOf('2026-12-20')).toBe(7); // Sunday
    });

    it('computes ISO week Monday across year boundaries', () => {
      expect(isoWeekStartOf('2026-01-01')).toBe('2025-12-29'); // Thu
      expect(isoWeekStartOf('2026-01-04')).toBe('2025-12-29'); // Sun
      expect(isoWeekStartOf('2026-01-05')).toBe('2026-01-05'); // Mon
      expect(isoWeekStartOf('2026-12-20')).toBe('2026-12-14'); // Sun
    });
  });

  describe('isFrequencyScheduledOn and isScheduledOn', () => {
    const base = { id: 'h-1', lifeAreaId: 'a-1', isArchived: false };

    it('handles DAILY frequency every day of the week', () => {
      const habit: AnalyticsHabit = {
        ...base,
        frequencyType: 'DAILY',
        frequencyConfig: null,
      };
      for (let d = 0; d < 7; d++) {
        const day = addDays('2026-12-14', d);
        expect(isScheduledOn(habit, day)).toBe(true);
      }
    });

    it('handles WEEKDAYS frequency (Mon-Fri true, Sat-Sun false)', () => {
      const habit: AnalyticsHabit = {
        ...base,
        frequencyType: 'WEEKDAYS',
        frequencyConfig: null,
      };
      expect(isScheduledOn(habit, '2026-12-14')).toBe(true); // Mon
      expect(isScheduledOn(habit, '2026-12-18')).toBe(true); // Fri
      expect(isScheduledOn(habit, '2026-12-19')).toBe(false); // Sat
      expect(isScheduledOn(habit, '2026-12-20')).toBe(false); // Sun
    });

    it('handles CUSTOM_DAYS frequency for selected ISO weekdays', () => {
      const habit: AnalyticsHabit = {
        ...base,
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [1, 3, 5] },
      };
      expect(isScheduledOn(habit, '2026-12-14')).toBe(true); // Mon
      expect(isScheduledOn(habit, '2026-12-15')).toBe(false); // Tue
      expect(isScheduledOn(habit, '2026-12-16')).toBe(true); // Wed
      expect(isScheduledOn(habit, '2026-12-17')).toBe(false); // Thu
      expect(isScheduledOn(habit, '2026-12-18')).toBe(true); // Fri
      expect(isScheduledOn(habit, '2026-12-19')).toBe(false); // Sat
      expect(isScheduledOn(habit, '2026-12-20')).toBe(false); // Sun
    });

    it('handles X_PER_WEEK frequency as flexibly scheduled any day when active', () => {
      const habit: AnalyticsHabit = {
        ...base,
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 3 },
      };
      expect(isScheduledOn(habit, '2026-12-14')).toBe(true);
      expect(isScheduledOn(habit, '2026-12-20')).toBe(true);
    });

    it('excludes archived habits from future/current schedule while respecting archivedAtDate', () => {
      const archivedNoDate: AnalyticsHabit = {
        ...base,
        isArchived: true,
        frequencyType: 'DAILY',
        frequencyConfig: null,
      };
      expect(isScheduledOn(archivedNoDate, '2026-12-14')).toBe(false);
      expect(isFrequencyScheduledOn(archivedNoDate, '2026-12-14')).toBe(true);

      const archivedWithDate: AnalyticsHabit = {
        ...base,
        isArchived: true,
        archivedAtDate: '2026-12-15',
        frequencyType: 'DAILY',
        frequencyConfig: null,
      };
      expect(isHabitActiveOn(archivedWithDate, '2026-12-14')).toBe(true);
      expect(isHabitActiveOn(archivedWithDate, '2026-12-15')).toBe(false);
      expect(isScheduledOn(archivedWithDate, '2026-12-14')).toBe(true);
      expect(isScheduledOn(archivedWithDate, '2026-12-15')).toBe(false);
    });

    it('respects createdAtDate boundary when provided', () => {
      const createdHabit: AnalyticsHabit = {
        ...base,
        createdAtDate: '2026-12-16',
        frequencyType: 'DAILY',
        frequencyConfig: null,
      };
      expect(isScheduledOn(createdHabit, '2026-12-15')).toBe(false);
      expect(isScheduledOn(createdHabit, '2026-12-16')).toBe(true);
      expect(isScheduledOn(createdHabit, '2026-12-17')).toBe(true);
    });
  });
});
