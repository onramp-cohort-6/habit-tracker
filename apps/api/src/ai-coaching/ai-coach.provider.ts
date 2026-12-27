import type {
  GoalDraftOutput,
  GoalDraftPromptContext,
  HabitAdjustmentOutput,
  HabitAdjustmentPromptContext,
  ProgramInsightOutput,
  ProgramInsightPromptContext,
  RecommendationPromptContext,
  RecommendationSet,
  WeeklyInsightOutput,
  WeeklyInsightPromptContext,
} from '@repo/contracts';

export const AI_COACH_PROVIDER = Symbol('AI_COACH_PROVIDER');

export interface AiCoachProvider {
  generateRecommendations(
    ctx: RecommendationPromptContext,
  ): Promise<RecommendationSet>;
  generateWeeklyInsight(
    ctx: WeeklyInsightPromptContext,
  ): Promise<WeeklyInsightOutput>;
  generateHabitAdjustment(
    ctx: HabitAdjustmentPromptContext,
  ): Promise<HabitAdjustmentOutput>;
  generateProgramInsight(
    ctx: ProgramInsightPromptContext,
  ): Promise<ProgramInsightOutput>;
  generateGoalDraftHabits(
    ctx: GoalDraftPromptContext,
  ): Promise<GoalDraftOutput>;
}
