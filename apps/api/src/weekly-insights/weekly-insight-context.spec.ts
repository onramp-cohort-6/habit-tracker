import { weeklyInsightPromptContextSchema } from '@repo/contracts';
import { buildWeeklyInsightContext } from './weekly-insight-context';
import { weeklyInsightKey, weeklyInsightWeek } from './weekly-insight-week';

describe('weekly insight context', () => {
  const input = {
    today: '2026-12-20',
    lifeAreaRows: ['career', 'health', 'social', 'learning'].map(
      (key, index) => ({
        id: `area-${key}`,
        key,
        name: key,
        colorHex: '#000000',
        sortOrder: index,
      }),
    ),
    analyticsHabits: [
      {
        id: 'career',
        lifeAreaId: 'area-career',
        isArchived: false,
        frequencyType: 'DAILY' as const,
      },
      {
        id: 'health',
        lifeAreaId: 'area-health',
        isArchived: false,
        frequencyType: 'X_PER_WEEK' as const,
        frequencyConfig: { target: 3 },
      },
    ],
    analyticsCheckIns: [
      {
        habitId: 'career',
        checkInDate: '2026-12-20',
        status: 'COMPLETED' as const,
      },
      {
        habitId: 'career',
        checkInDate: '2026-12-19',
        status: 'COMPLETED' as const,
      },
      {
        habitId: 'health',
        checkInDate: '2026-12-20',
        status: 'COMPLETED' as const,
      },
    ],
  };

  it('uses J2 percentages and aggregates current streaks without including identifying fields', () => {
    const privateInput = {
      ...input,
      name: 'PRIVATE NAME',
      email: 'private@example.com',
      notes: 'PRIVATE NOTES',
      analyticsHabits: input.analyticsHabits.map((habit) => ({
        ...habit,
        title: 'PRIVATE TITLE',
        notes: 'PRIVATE HABIT NOTES',
      })),
      analyticsCheckIns: input.analyticsCheckIns.map((checkIn) => ({
        ...checkIn,
        notes: 'PRIVATE CHECK-IN NOTES',
      })),
    };
    const context = buildWeeklyInsightContext(privateInput, '2026-12-14');
    expect(context).toEqual({
      weekStartDate: '2026-12-14',
      periodStart: '2026-12-14',
      periodEnd: '2026-12-20',
      areaCompletionRates: { career: 29, health: 33, social: 0, learning: 0 },
      weakestLifeArea: 'social',
      activeStreaks: [{ lifeArea: 'career', count: 2, unit: 'days' }],
    });
    expect(JSON.stringify(context)).not.toMatch(
      /PRIVATE|private@example|notes|title|name|email|habitId|userId|organizationId/,
    );
    expect(
      weeklyInsightPromptContextSchema.safeParse({
        ...context,
        notes: 'private',
      }).success,
    ).toBe(false);
    expect(
      weeklyInsightPromptContextSchema.safeParse({
        ...context,
        activeStreaks: [
          { lifeArea: 'career', count: 2, unit: 'days', title: 'private' },
        ],
      }).success,
    ).toBe(false);
  });

  it('ignores archived habits and unavailable areas when choosing the weakest area', () => {
    const result = buildWeeklyInsightContext(
      {
        ...input,
        lifeAreaRows: input.lifeAreaRows.filter(
          (area) => area.key === 'career' || area.key === 'health',
        ),
        analyticsHabits: input.analyticsHabits.map((habit) => ({
          ...habit,
          isArchived: habit.id === 'health',
        })),
      },
      '2026-12-14',
    );
    expect(result.weakestLifeArea).toBe('health');
    expect(result.activeStreaks).toEqual([
      { lifeArea: 'career', count: 2, unit: 'days' },
    ]);
  });

  it('handles a new member without inventing progress', () => {
    expect(
      buildWeeklyInsightContext(
        { ...input, analyticsHabits: [], analyticsCheckIns: [] },
        '2026-12-14',
      ),
    ).toMatchObject({
      areaCompletionRates: { career: 0, health: 0, social: 0, learning: 0 },
      weakestLifeArea: 'career',
      activeStreaks: [],
    });
  });

  it.each([
    ['2026-12-20T23:59:59Z', '2026-12-14'],
    ['2026-12-21T00:00:00Z', '2026-12-21'],
    ['2027-01-01T12:00:00Z', '2026-12-28'],
    ['2027-01-04T00:00:00Z', '2027-01-04'],
  ])('identifies the UTC ISO week for %s', (instant, week) => {
    expect(weeklyInsightWeek(new Date(instant))).toBe(week);
    expect(weeklyInsightKey('org', 'user', week)).toBe(
      `weekly-insight-org-user-${week}`,
    );
  });
});
