import { Injectable, Logger } from '@nestjs/common';
import {
  lifeAreaKeySchema,
  recommendationPromptContextSchema,
  recommendationSetSchema,
  weeklyInsightPromptContextSchema,
  weeklyInsightOutputSchema,
  habitAdjustmentPromptContextSchema,
  habitAdjustmentOutputSchema,
  programInsightPromptContextSchema,
  programInsightOutputSchema,
  type RecommendationPromptContext,
  type RecommendationSet,
  type WeeklyInsightPromptContext,
  type HabitAdjustmentPromptContext,
  type ProgramInsightPromptContext,
} from '@repo/contracts';
import type { AiCoachProvider } from './ai-coach.provider';

const ACTIVITIES = {
  career: [
    'plan your top priority',
    'review your progress',
    'organize your workspace',
  ],
  health: [
    'take a gentle walk',
    'stretch comfortably',
    'pause for a quiet break',
  ],
  social: [
    'send a thoughtful message',
    'thank someone',
    'check in with a friend',
  ],
  learning: ['read something new', 'practice a skill', 'review a useful idea'],
} as const;

@Injectable()
export class StubAiCoachProvider implements AiCoachProvider {
  private readonly logger = new Logger(StubAiCoachProvider.name);

  generateRecommendations(input: RecommendationPromptContext) {
    const ctx = recommendationPromptContextSchema.parse(input);
    const gentle = ctx.profile.stressLevel >= 7 || ctx.profile.sleepHours < 6;
    const minutes = gentle ? [1, 2, 3, 5] : [5, 10, 15, 20];
    const excluded = new Set(
      [...ctx.activeHabitTitles, ...ctx.dismissedTitles].map((title) =>
        title.trim().toLowerCase(),
      ),
    );
    const recommendations = Object.fromEntries(
      lifeAreaKeySchema.options.map((area) => [
        area,
        minutes
          .flatMap((duration) =>
            ACTIVITIES[area].map((activity) => ({
              title: `Take ${duration} ${duration === 1 ? 'minute' : 'minutes'} to ${activity}`,
              rationale: gentle
                ? 'Keep the effort small while stress is high or sleep is limited.'
                : `A steady routine supports ${ctx.profile.goals[0] ?? 'a balanced day'}.`,
              frequency: {
                frequencyType: gentle ? 'DAILY' : 'WEEKDAYS',
                frequencyConfig: {},
              },
            })),
          )
          .filter((suggestion) => !excluded.has(suggestion.title.toLowerCase()))
          .slice(0, 3),
      ]),
    ) as RecommendationSet['recommendations'];
    this.logger.debug('Generated deterministic recommendations');
    return Promise.resolve(recommendationSetSchema.parse({ recommendations }));
  }

  generateWeeklyInsight(input: WeeklyInsightPromptContext) {
    const ctx = weeklyInsightPromptContextSchema.parse(input);
    this.logger.debug('Generated deterministic weekly insight');
    return Promise.resolve(
      weeklyInsightOutputSchema.parse({
        weakestLifeArea: ctx.weakestLifeArea,
        summaryParagraph: `Your ${ctx.weakestLifeArea} completion was ${ctx.areaCompletionRates[ctx.weakestLifeArea]}% this week. Try one small action in this area and build from there. Rest days are part of a sustainable routine.`,
      }),
    );
  }

  generateHabitAdjustment(input: HabitAdjustmentPromptContext) {
    const ctx = habitAdjustmentPromptContextSchema.parse(input);
    this.logger.debug('Generated deterministic habit adjustment');
    return Promise.resolve(
      habitAdjustmentOutputSchema.parse({
        suggestedTitle: `Try two minutes: ${ctx.title}`.slice(0, 120),
        frequency: {
          frequencyType: 'X_PER_WEEK',
          frequencyConfig: { target: 2 },
        },
        rationale:
          'Reduce the effort and weekly target to make restarting manageable.',
      }),
    );
  }

  generateProgramInsight(input: ProgramInsightPromptContext) {
    const ctx = programInsightPromptContextSchema.parse(input);
    this.logger.debug('Generated deterministic program insight');
    return Promise.resolve(
      programInsightOutputSchema.parse({
        summaryMarkdown: `- ${ctx.activeMemberCount} participants contributed to this reporting period.\n- Participation is ${ctx.participationRate}%; completion changed by ${ctx.completionDelta} percentage points.\n- Encourage optional, small routines across all four life areas.`,
      }),
    );
  }
}
