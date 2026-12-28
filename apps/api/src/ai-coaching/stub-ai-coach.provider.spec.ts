import {
  frequencySchema,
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
        expect(frequencySchema.safeParse(suggestion.frequency).success).toBe(
          true,
        );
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
      });
    }
  });

  it('validates weekly insights and the provisional outputs', async () => {
    const rates = { career: 80, health: 75, social: 30, learning: 60 };
    const weekly = await provider.generateWeeklyInsight({
      weekStartDate: '2026-12-14',
      periodStart: '2026-12-08',
      periodEnd: '2026-12-14',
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
          missRate: 43,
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

  it('deterministically halves numeric targets and eases frequency for habit adjustments', async () => {
    const readInput = {
      title: 'Read 30 pages',
      frequency: { frequencyType: 'DAILY' as const, frequencyConfig: {} },
      missedScheduledCount: 3,
      missRate: 43,
      stressLevel: 8,
      sleepHours: 5.5,
    };
    const readOutput = await provider.generateHabitAdjustment(readInput);
    expect(readOutput).toEqual(
      await provider.generateHabitAdjustment(readInput),
    );
    expect(readOutput.suggestedTitle).toBe('Read 15 pages');
    expect(readOutput.frequency).toEqual({
      frequencyType: 'WEEKDAYS',
    });
    expect(readOutput.rationale).toContain('43%');
    expect(readOutput.rationale.toLowerCase()).toContain('stress');
    expect(readOutput.rationale.toLowerCase()).toContain('sleep');

    const waterOutput = await provider.generateHabitAdjustment({
      title: 'Drink 2L of water',
      frequency: { frequencyType: 'WEEKDAYS', frequencyConfig: {} },
      missedScheduledCount: 3,
      missRate: 60,
      stressLevel: null,
      sleepHours: null,
    });
    expect(waterOutput.suggestedTitle).toBe('Drink 1L of water');
    expect(waterOutput.frequency).toEqual({
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: 3 },
    });
    expect(waterOutput.rationale).toContain('60%');

    const clockOutput = await provider.generateHabitAdjustment({
      title: 'Lights out by 23:00',
      frequency: {
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 4 },
      },
      missedScheduledCount: 3,
      missRate: 75,
      stressLevel: 4,
      sleepHours: 7,
    });
    expect(clockOutput.suggestedTitle).toBe(
      '5-minute version: Lights out by 23:00',
    );
    expect(clockOutput.frequency).toEqual({
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: 2 },
    });

    const customOutput = await provider.generateHabitAdjustment({
      title: 'Practice guitar',
      frequency: {
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [5, 1, 3] },
      },
      missedScheduledCount: 4,
      missRate: 67,
      stressLevel: 3,
      sleepHours: 8,
    });
    expect(customOutput.suggestedTitle).toBe(
      '5-minute version: Practice guitar',
    );
    expect(customOutput.frequency).toEqual({
      frequencyType: 'CUSTOM_DAYS',
      frequencyConfig: { days: [1] },
    });

    const singleCustomOutput = await provider.generateHabitAdjustment({
      title: 'Weekly review',
      frequency: {
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [7] },
      },
      missedScheduledCount: 2,
      missRate: 100,
      stressLevel: null,
      sleepHours: null,
    });
    expect(singleCustomOutput.frequency).toEqual({
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: 1 },
    });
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

  it('accepts null, omitted, or empty object config for DAILY/WEEKDAYS and rejects invalid configs', () => {
    expect(
      frequencySchema.safeParse({
        frequencyType: 'DAILY',
        frequencyConfig: null,
      }).success,
    ).toBe(true);
    expect(
      frequencySchema.safeParse({
        frequencyType: 'DAILY',
      }).success,
    ).toBe(true);
    expect(
      frequencySchema.safeParse({
        frequencyType: 'WEEKDAYS',
        frequencyConfig: {},
      }).success,
    ).toBe(true);
    expect(
      frequencySchema.safeParse({
        frequencyType: 'DAILY',
        frequencyConfig: { extra: 1 },
      }).success,
    ).toBe(false);
    expect(
      frequencySchema.safeParse({
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [1, 1] },
      }).success,
    ).toBe(false);
    expect(
      frequencySchema.safeParse({
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 8 },
      }).success,
    ).toBe(false);
    expect(
      frequencySchema.safeParse({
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
