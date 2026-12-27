import { Injectable, Logger } from '@nestjs/common';
import {
  goalDraftOutputSchema,
  goalDraftPromptContextSchema,
  lifeAreaKeySchema,
  recommendationPromptContextSchema,
  recommendationSetSchema,
  weeklyInsightPromptContextSchema,
  weeklyInsightOutputSchema,
  habitAdjustmentPromptContextSchema,
  habitAdjustmentOutputSchema,
  programInsightPromptContextSchema,
  programInsightOutputSchema,
  type GoalDraftPromptContext,
  type RecommendationPromptContext,
  type RecommendationSet,
  type WeeklyInsightPromptContext,
  type HabitAdjustmentPromptContext,
  type HabitFrequency,
  type ProgramInsightPromptContext,
} from '@repo/contracts';
import type { AiCoachProvider } from './ai-coach.provider';

const TARGET_NUMBER_PATTERN = /(?<![:\d])(\d+)(?![:\d])/g;

function buildEasierTitle(title: string): string {
  for (const match of title.matchAll(TARGET_NUMBER_PATTERN)) {
    const raw = match[1];
    const index = match.index;
    if (raw === undefined || index === undefined) continue;
    const numeric = Number(raw);
    if (numeric >= 2) {
      const halved = Math.max(1, Math.floor(numeric / 2));
      return `${title.slice(0, index)}${halved}${title.slice(index + raw.length)}`.slice(
        0,
        120,
      );
    }
  }
  return `5-minute version: ${title}`.slice(0, 120);
}

function buildEasierFrequency(frequency: HabitFrequency): HabitFrequency {
  switch (frequency.frequencyType) {
    case 'DAILY':
      return { frequencyType: 'WEEKDAYS', frequencyConfig: {} };
    case 'WEEKDAYS':
      return { frequencyType: 'X_PER_WEEK', frequencyConfig: { target: 3 } };
    case 'X_PER_WEEK':
      return {
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: {
          target: Math.max(1, Math.floor(frequency.frequencyConfig.target / 2)),
        },
      };
    case 'CUSTOM_DAYS': {
      const uniqueSorted = [...new Set(frequency.frequencyConfig.days)].sort(
        (a, b) => a - b,
      );
      if (uniqueSorted.length <= 1) {
        return { frequencyType: 'X_PER_WEEK', frequencyConfig: { target: 1 } };
      }
      return {
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: {
          days: uniqueSorted.slice(
            0,
            Math.max(1, Math.floor(uniqueSorted.length / 2)),
          ),
        },
      };
    }
  }
}

function buildAdjustmentRationale(ctx: HabitAdjustmentPromptContext): string {
  const pressureFactors: string[] = [];
  if (ctx.stressLevel !== null && ctx.stressLevel >= 7) {
    pressureFactors.push(`high stress (${ctx.stressLevel}/10)`);
  }
  if (ctx.sleepHours !== null && ctx.sleepHours < 6) {
    pressureFactors.push(`short sleep (${ctx.sleepHours}h)`);
  }

  const suffix =
    pressureFactors.length > 0
      ? ` while managing ${pressureFactors.join(' and ')}`
      : '';

  return `You missed ${ctx.missRate}% of scheduled check-ins; a lighter target makes restarting easier${suffix}.`.slice(
    0,
    400,
  );
}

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
        summaryParagraph: `Your ${ctx.weakestLifeArea} completion was ${ctx.areaCompletionRates[ctx.weakestLifeArea]}% over the past seven days. Try one small action in this area and build from there. Rest days are part of a sustainable routine.`,
      }),
    );
  }

  generateHabitAdjustment(input: HabitAdjustmentPromptContext) {
    const ctx = habitAdjustmentPromptContextSchema.parse(input);
    this.logger.debug('Generated deterministic habit adjustment');
    return Promise.resolve(
      habitAdjustmentOutputSchema.parse({
        suggestedTitle: buildEasierTitle(ctx.title),
        frequency: buildEasierFrequency(ctx.frequency),
        rationale: buildAdjustmentRationale(ctx),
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

  generateGoalDraftHabits(input: GoalDraftPromptContext) {
    const ctx = goalDraftPromptContextSchema.parse(input);
    const shortGoal = ctx.goalTitle.trim().slice(0, 48);
    const templates = [
      {
        title: `Plan 10 minutes for ${shortGoal}`,
        rationale: `Creates a clear daily trigger to advance "${shortGoal}".`,
        frequency: { frequencyType: 'WEEKDAYS' as const, frequencyConfig: {} },
      },
      {
        title: `20-minute focused session: ${shortGoal}`,
        rationale: `Builds steady momentum without overwhelming your schedule.`,
        frequency: {
          frequencyType: 'X_PER_WEEK' as const,
          frequencyConfig: { target: 3 },
        },
      },
      {
        title: `Quick evening check on ${shortGoal}`,
        rationale: `Reinforces consistency and surfaces blockers early.`,
        frequency: { frequencyType: 'DAILY' as const, frequencyConfig: {} },
      },
      {
        title: `Share progress update on ${shortGoal}`,
        rationale: `Light accountability keeps long-term goals moving forward.`,
        frequency: {
          frequencyType: 'X_PER_WEEK' as const,
          frequencyConfig: { target: 1 },
        },
      },
      {
        title: `Review weekly milestone for ${shortGoal}`,
        rationale: `Helps adjust effort before fatigue sets in.`,
        frequency: {
          frequencyType: 'CUSTOM_DAYS' as const,
          frequencyConfig: { days: [5] },
        },
      },
      {
        title: `5-minute starter step toward ${shortGoal}`,
        rationale: `Lowers friction on busy days so streaks stay alive.`,
        frequency: { frequencyType: 'DAILY' as const, frequencyConfig: {} },
      },
    ];
    const habits = templates.slice(0, ctx.habitCount).map((item, idx) => ({
      title: item.title.slice(0, 120),
      rationale: item.rationale.slice(0, 300),
      lifeAreaKey:
        ctx.availableLifeAreas[idx % ctx.availableLifeAreas.length] ?? 'health',
      frequency: item.frequency,
    }));
    this.logger.debug('Generated deterministic goal draft habits');
    return Promise.resolve(goalDraftOutputSchema.parse({ habits }));
  }
}
