import type { IsoDateString } from '@repo/contracts';
import type {
  AnalyticsCheckIn,
  AnalyticsHabit,
  AnalyticsLifeArea,
} from './analytics.types';
import { overallScore, weeklyAreaCompletion } from './score-calculator';

const AREAS: AnalyticsLifeArea[] = [
  {
    id: 'area-career',
    key: 'career',
    name: 'Career',
    colorHex: '#3B82F6',
    sortOrder: 1,
  },
  {
    id: 'area-health',
    key: 'health',
    name: 'Health',
    colorHex: '#10B981',
    sortOrder: 2,
  },
  {
    id: 'area-social',
    key: 'social',
    name: 'Social',
    colorHex: '#F59E0B',
    sortOrder: 3,
  },
  {
    id: 'area-learning',
    key: 'learning',
    name: 'Learning',
    colorHex: '#8B5CF6',
    sortOrder: 4,
  },
];

const trailing7Days = (today: IsoDateString): IsoDateString[] => [
  '2026-12-14',
  '2026-12-15',
  '2026-12-16',
  '2026-12-17',
  '2026-12-18',
  '2026-12-19',
  today,
];

describe('score-calculator', () => {
  describe('weeklyAreaCompletion', () => {
    it('computes 0% cleanly without NaN when user has no habits', () => {
      const result = weeklyAreaCompletion(AREAS, [], [], '2026-12-20');
      expect(result).toHaveLength(4);
      for (const item of result) {
        expect(item.activeHabitCount).toBe(0);
        expect(item.completedCount).toBe(0);
        expect(item.scheduledCount).toBe(0);
        expect(item.completionPercent).toBe(0);
        expect(Number.isNaN(item.completionPercent)).toBe(false);
      }
    });

    it('calculates trailing 7-day completion across all 4 frequency types and clamps to 100%', () => {
      const today: IsoDateString = '2026-12-20'; // Sunday -> window Dec 14..20 (Mon..Sun)
      const habits: AnalyticsHabit[] = [
        {
          id: 'h-daily',
          lifeAreaId: 'area-career',
          isArchived: false,
          frequencyType: 'DAILY',
          frequencyConfig: null,
        },
        {
          id: 'h-weekdays',
          lifeAreaId: 'area-health',
          isArchived: false,
          frequencyType: 'WEEKDAYS',
          frequencyConfig: null,
        },
        {
          id: 'h-custom',
          lifeAreaId: 'area-social',
          isArchived: false,
          frequencyType: 'CUSTOM_DAYS',
          frequencyConfig: { days: [1, 3, 5] },
        },
        {
          id: 'h-weekly',
          lifeAreaId: 'area-learning',
          isArchived: false,
          frequencyType: 'X_PER_WEEK',
          frequencyConfig: { target: 2 },
        },
        {
          id: 'h-archived',
          lifeAreaId: 'area-career',
          isArchived: true,
          frequencyType: 'DAILY',
          frequencyConfig: null,
        },
      ];

      const checkIns: AnalyticsCheckIn[] = [
        // Career DAILY: 5 of 7 completed
        { habitId: 'h-daily', checkInDate: '2026-12-14', status: 'COMPLETED' },
        { habitId: 'h-daily', checkInDate: '2026-12-15', status: 'COMPLETED' },
        { habitId: 'h-daily', checkInDate: '2026-12-16', status: 'COMPLETED' },
        { habitId: 'h-daily', checkInDate: '2026-12-17', status: 'COMPLETED' },
        { habitId: 'h-daily', checkInDate: '2026-12-18', status: 'COMPLETED' },
        // Outside 7-day window -> ignored
        { habitId: 'h-daily', checkInDate: '2026-12-13', status: 'COMPLETED' },
        // Health WEEKDAYS: 5 of 5 completed -> 100%
        {
          habitId: 'h-weekdays',
          checkInDate: '2026-12-14',
          status: 'COMPLETED',
        },
        {
          habitId: 'h-weekdays',
          checkInDate: '2026-12-15',
          status: 'COMPLETED',
        },
        {
          habitId: 'h-weekdays',
          checkInDate: '2026-12-16',
          status: 'COMPLETED',
        },
        {
          habitId: 'h-weekdays',
          checkInDate: '2026-12-17',
          status: 'COMPLETED',
        },
        {
          habitId: 'h-weekdays',
          checkInDate: '2026-12-18',
          status: 'COMPLETED',
        },
        // Social CUSTOM_DAYS [1,3,5]: 1 of 3 scheduled completed
        { habitId: 'h-custom', checkInDate: '2026-12-14', status: 'COMPLETED' },
        { habitId: 'h-custom', checkInDate: '2026-12-16', status: 'SKIPPED' },
        // Learning X_PER_WEEK target 2: 4 completions -> clamped to 2/2 = 100%
        {
          habitId: 'h-weekly',
          checkInDate: '2026-12-14',
          status: 'COMPLETED',
        },
        {
          habitId: 'h-weekly',
          checkInDate: '2026-12-15',
          status: 'COMPLETED',
        },
        {
          habitId: 'h-weekly',
          checkInDate: '2026-12-16',
          status: 'COMPLETED',
        },
        {
          habitId: 'h-weekly',
          checkInDate: '2026-12-17',
          status: 'COMPLETED',
        },
      ];

      const result = weeklyAreaCompletion(AREAS, habits, checkIns, today);
      expect(result).toEqual([
        {
          lifeAreaId: 'area-career',
          key: 'career',
          name: 'Career',
          colorHex: '#3B82F6',
          sortOrder: 1,
          activeHabitCount: 1,
          completedCount: 5,
          scheduledCount: 7,
          completionPercent: 71,
        },
        {
          lifeAreaId: 'area-health',
          key: 'health',
          name: 'Health',
          colorHex: '#10B981',
          sortOrder: 2,
          activeHabitCount: 1,
          completedCount: 5,
          scheduledCount: 5,
          completionPercent: 100,
        },
        {
          lifeAreaId: 'area-social',
          key: 'social',
          name: 'Social',
          colorHex: '#F59E0B',
          sortOrder: 3,
          activeHabitCount: 1,
          completedCount: 1,
          scheduledCount: 3,
          completionPercent: 33,
        },
        {
          lifeAreaId: 'area-learning',
          key: 'learning',
          name: 'Learning',
          colorHex: '#8B5CF6',
          sortOrder: 4,
          activeHabitCount: 1,
          completedCount: 2,
          scheduledCount: 2,
          completionPercent: 100,
        },
      ]);
    });
  });

  describe('overallScore', () => {
    it('returns 0 for a brand-new user with no active habits', () => {
      expect(overallScore(AREAS, [], [], '2026-12-20')).toBe(0);
    });

    it('returns 100 when all active areas have 100% completion and saturated streaks', () => {
      const today: IsoDateString = '2026-12-20';
      const habits: AnalyticsHabit[] = [
        {
          id: 'h-1',
          lifeAreaId: 'area-career',
          isArchived: false,
          frequencyType: 'DAILY',
          frequencyConfig: null,
        },
        {
          id: 'h-2',
          lifeAreaId: 'area-learning',
          isArchived: false,
          frequencyType: 'X_PER_WEEK',
          frequencyConfig: { target: 2 },
        },
      ];
      const checkIns: AnalyticsCheckIn[] = [
        ...trailing7Days(today).map((checkInDate) => ({
          habitId: 'h-1',
          checkInDate,
          status: 'COMPLETED' as const,
        })),
        { habitId: 'h-2', checkInDate: '2026-12-14', status: 'COMPLETED' },
        { habitId: 'h-2', checkInDate: '2026-12-16', status: 'COMPLETED' },
      ];

      expect(overallScore(AREAS, habits, checkIns, today)).toBe(100);
    });

    it('weights active life areas equally so heavily populated areas do not mask neglected areas', () => {
      const today: IsoDateString = '2026-12-20';
      const dates = trailing7Days(today);

      // Career has 5 habits all at 100% (7-day streaks)
      // Health has 1 habit at 0% (0-day streak)
      // Social & Learning have 0 active habits (excluded from mean)
      const careerHabits: AnalyticsHabit[] = [1, 2, 3, 4, 5].map((i) => ({
        id: `c-${i}`,
        lifeAreaId: 'area-career',
        isArchived: false,
        frequencyType: 'DAILY',
        frequencyConfig: null,
      }));
      const healthHabit: AnalyticsHabit = {
        id: 'h-1',
        lifeAreaId: 'area-health',
        isArchived: false,
        frequencyType: 'DAILY',
        frequencyConfig: null,
      };
      const checkIns: AnalyticsCheckIn[] = careerHabits.flatMap((h) =>
        dates.map((checkInDate) => ({
          habitId: h.id,
          checkInDate,
          status: 'COMPLETED' as const,
        })),
      );

      // areaBalance = (100 + 0) / 2 = 50
      // streakConsistency = (5 * 100 + 0) / 6 = 83.333...
      // overallScore = Math.round(50 * 0.85 + 83.3333 * 0.15) = Math.round(42.5 + 12.5) = 55
      expect(
        overallScore(AREAS, [...careerHabits, healthHabit], checkIns, today),
      ).toBe(55);
    });
  });
});
