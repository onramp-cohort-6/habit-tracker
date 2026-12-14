import type { IsoDateString } from '@repo/contracts';
import type { AnalyticsCheckIn, AnalyticsHabit } from './analytics.types';
import { heatmap30, intensityLevelFor } from './heatmap';

describe('heatmap', () => {
  describe('intensityLevelFor', () => {
    it('maps completion ratios to levels 0..4 accurately', () => {
      expect(intensityLevelFor(0, 0)).toBe(0);
      expect(intensityLevelFor(0, 4)).toBe(0);
      expect(intensityLevelFor(1, 4)).toBe(1); // 0.25
      expect(intensityLevelFor(2, 4)).toBe(2); // 0.50
      expect(intensityLevelFor(3, 4)).toBe(3); // 0.75
      expect(intensityLevelFor(4, 4)).toBe(4); // 1.00
      expect(intensityLevelFor(5, 4)).toBe(4); // clamped
    });
  });

  describe('heatmap30', () => {
    it('returns 30 chronological cells of zeros when there are no habits or check-ins', () => {
      const cells = heatmap30([], [], '2026-12-30');
      expect(cells).toHaveLength(30);
      expect(cells[0]?.date).toBe('2026-12-01');
      expect(cells[29]?.date).toBe('2026-12-30');
      for (const cell of cells) {
        expect(cell.completedCount).toBe(0);
        expect(cell.scheduledCount).toBe(0);
        expect(cell.intensityLevel).toBe(0);
      }
    });

    it('counts completed active habits, ignores SKIPPED, and keeps archived history without future expectations', () => {
      const today: IsoDateString = '2026-12-10';
      const habits: AnalyticsHabit[] = [
        {
          id: 'h-1',
          lifeAreaId: 'area-1',
          isArchived: false,
          frequencyType: 'DAILY',
          frequencyConfig: null,
        },
        {
          id: 'h-2',
          lifeAreaId: 'area-1',
          isArchived: false,
          frequencyType: 'DAILY',
          frequencyConfig: null,
        },
        {
          id: 'h-3',
          lifeAreaId: 'area-1',
          isArchived: false,
          frequencyType: 'DAILY',
          frequencyConfig: null,
        },
        {
          id: 'h-4',
          lifeAreaId: 'area-1',
          isArchived: false,
          frequencyType: 'DAILY',
          frequencyConfig: null,
        },
        {
          id: 'h-archived',
          lifeAreaId: 'area-1',
          isArchived: true,
          frequencyType: 'DAILY',
          frequencyConfig: null,
        },
      ];

      const checkIns: AnalyticsCheckIn[] = [
        // Dec 07: 1/4 active -> level 1
        { habitId: 'h-1', checkInDate: '2026-12-07', status: 'COMPLETED' },
        { habitId: 'h-2', checkInDate: '2026-12-07', status: 'SKIPPED' },
        // Dec 08: 2/4 active -> level 2
        { habitId: 'h-1', checkInDate: '2026-12-08', status: 'COMPLETED' },
        { habitId: 'h-2', checkInDate: '2026-12-08', status: 'COMPLETED' },
        // Dec 09: 3/4 active -> level 3
        { habitId: 'h-1', checkInDate: '2026-12-09', status: 'COMPLETED' },
        { habitId: 'h-2', checkInDate: '2026-12-09', status: 'COMPLETED' },
        { habitId: 'h-3', checkInDate: '2026-12-09', status: 'COMPLETED' },
        // Dec 10: all 4 active + 1 historical archived completion -> 5 completed, scheduled >= 5 -> level 4
        { habitId: 'h-1', checkInDate: '2026-12-10', status: 'COMPLETED' },
        { habitId: 'h-2', checkInDate: '2026-12-10', status: 'COMPLETED' },
        { habitId: 'h-3', checkInDate: '2026-12-10', status: 'COMPLETED' },
        { habitId: 'h-4', checkInDate: '2026-12-10', status: 'COMPLETED' },
        {
          habitId: 'h-archived',
          checkInDate: '2026-12-10',
          status: 'COMPLETED',
        },
      ];

      const cells = heatmap30(habits, checkIns, today, 5);
      expect(cells).toEqual([
        {
          date: '2026-12-06',
          completedCount: 0,
          scheduledCount: 4,
          intensityLevel: 0,
        },
        {
          date: '2026-12-07',
          completedCount: 1,
          scheduledCount: 4,
          intensityLevel: 1,
        },
        {
          date: '2026-12-08',
          completedCount: 2,
          scheduledCount: 4,
          intensityLevel: 2,
        },
        {
          date: '2026-12-09',
          completedCount: 3,
          scheduledCount: 4,
          intensityLevel: 3,
        },
        {
          date: '2026-12-10',
          completedCount: 5,
          scheduledCount: 5,
          intensityLevel: 4,
        },
      ]);
    });
  });
});
