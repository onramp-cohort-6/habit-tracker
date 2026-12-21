import {
  habitFrequencySchema,
  recommendationSetSchema,
  weeklyInsightOutputSchema,
  habitAdjustmentOutputSchema,
  programInsightOutputSchema,
  type RecommendationPromptContext,
} from '@repo/contracts';
import { StubAiCoachProvider } from './stub-ai-coach.provider';

describe('StubAiCoachProvider', () => {
  const provider = new StubAiCoachProvider();
  const context: RecommendationPromptContext = {
    profile: {
      age: 28,
      jobTitle: 'Designer',
      goals: ['Read more'],
      stressLevel: 4,
      sleepHours: 7,
    },
    activeHabitTitles: [],
    dismissedTitles: [],
  };

  it('returns deterministic validated suggestions for every life area', async () => {
    const output = await provider.generateRecommendations(context);
    expect(output).toEqual(await provider.generateRecommendations(context));
    expect(recommendationSetSchema.safeParse(output).success).toBe(true);
    expect(Object.keys(output.recommendations)).toEqual([
      'career',
      'health',
      'social',
      'learning',
    ]);
    for (const suggestions of Object.values(output.recommendations)) {
      expect(suggestions).toHaveLength(3);
      for (const suggestion of suggestions)
        expect(
          habitFrequencySchema.safeParse(suggestion.frequency).success,
        ).toBe(true);
    }
  });

  it('reduces effort for high stress or limited sleep and excludes dismissed/active titles', async () => {
    const first = await provider.generateRecommendations(context);
    const active = first.recommendations.career[0]!.title;
    const dismissed = first.recommendations.health[0]!.title;
    const next = await provider.generateRecommendations({
      ...context,
      activeHabitTitles: [active],
      dismissedTitles: [dismissed],
    });
    const titles = Object.values(next.recommendations)
      .flat()
      .map((item) => item.title);
    expect(titles).not.toContain(active);
    expect(titles).not.toContain(dismissed);
    for (const profile of [
      { ...context.profile, stressLevel: 8 },
      { ...context.profile, sleepHours: 5 },
    ]) {
      const output = await provider.generateRecommendations({
        ...context,
        profile,
      });
      expect(output.recommendations.health[0]!.title).toContain('1 minute');
      expect(output.recommendations.health[0]!.frequency).toEqual({
        frequencyType: 'DAILY',
        frequencyConfig: {},
      });
    }
  });

  it('validates weekly insights and the provisional outputs', async () => {
    const rates = { career: 80, health: 75, social: 30, learning: 60 };
    const weekly = await provider.generateWeeklyInsight({
      weekStartDate: '2026-12-14',
      areaCompletionRates: rates,
      weakestLifeArea: 'social',
      activeStreaks: [],
    });
    expect(weeklyInsightOutputSchema.safeParse(weekly).success).toBe(true);
    expect(weekly.summaryParagraph).toContain('30%');
    expect(
      habitAdjustmentOutputSchema.safeParse(
        await provider.generateHabitAdjustment({
          title: 'Read 30 pages',
          frequency: { frequencyType: 'DAILY', frequencyConfig: {} },
          missedScheduledCount: 3,
          stressLevel: 8,
          sleepHours: 6,
        }),
      ).success,
    ).toBe(true);
    expect(
      programInsightOutputSchema.safeParse(
        await provider.generateProgramInsight({
          periodStart: '2026-12-14',
          periodEnd: '2026-12-20',
          activeMemberCount: 5,
          participationRate: 75,
          areaCompletionRates: rates,
          completionDelta: 3,
        }),
      ).success,
    ).toBe(true);
  });

  it('rejects program prompts below k=5 or containing member data', () => {
    const base = {
      periodStart: '2026-12-14',
      periodEnd: '2026-12-20',
      participationRate: 75,
      areaCompletionRates: { career: 80, health: 75, social: 30, learning: 60 },
      completionDelta: 3,
    };
    expect(() =>
      provider.generateProgramInsight({ ...base, activeMemberCount: 4 }),
    ).toThrow();
    expect(() =>
      provider.generateProgramInsight({
        ...base,
        activeMemberCount: 5,
        members: ['private'],
      } as never),
    ).toThrow();
  });

  it('rejects invalid frequency configurations and incomplete recommendation sets', () => {
    expect(
      habitFrequencySchema.safeParse({
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 8 },
      }).success,
    ).toBe(false);
    expect(
      habitFrequencySchema.safeParse({
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [0] },
      }).success,
    ).toBe(false);
    expect(
      recommendationSetSchema.safeParse({ recommendations: { career: [] } })
        .success,
    ).toBe(false);
  });
});
