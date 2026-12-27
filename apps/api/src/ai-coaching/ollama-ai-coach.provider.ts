import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  goalDraftOutputSchema,
  goalDraftPromptContextSchema,
  recommendationPromptContextSchema,
  recommendationSetSchema,
  weeklyInsightPromptContextSchema,
  weeklyInsightOutputSchema,
  habitAdjustmentPromptContextSchema,
  habitAdjustmentOutputSchema,
  programInsightPromptContextSchema,
  programInsightOutputSchema,
  ollamaChatRequestSchema,
  ollamaChatResponseSchema,
  type GoalDraftPromptContext,
  type RecommendationPromptContext,
  type WeeklyInsightPromptContext,
  type HabitAdjustmentPromptContext,
  type ProgramInsightPromptContext,
} from '@repo/contracts';
import type { AiCoachProvider } from './ai-coach.provider';
import { buildCoachPrompt } from './prompts/build-coach-prompt';

@Injectable()
export class OllamaAiCoachProvider implements AiCoachProvider {
  private readonly logger = new Logger(OllamaAiCoachProvider.name);

  constructor(private readonly config: ConfigService) {}

  generateRecommendations(ctx: RecommendationPromptContext) {
    return this.generate(
      'Suggest 3 concise habits for each life area with distinct titles and one-line rationales. Exclude active and dismissed titles. Scale effort to stress and sleep.',
      recommendationPromptContextSchema.parse(ctx),
      recommendationSetSchema,
    );
  }

  generateWeeklyInsight(ctx: WeeklyInsightPromptContext) {
    return this.generate(
      'Write one encouraging paragraph of 2–4 sentences about the supplied weakest life area over periodStart through periodEnd. Return exactly the supplied weakestLifeArea key. Quote its supplied completion percentage without recalculating it. Active streaks are aggregate counts per life area, not habit titles. Suggest one small next step; do not invent personal details.',
      weeklyInsightPromptContextSchema.parse(ctx),
      weeklyInsightOutputSchema,
    );
  }

  generateHabitAdjustment(ctx: HabitAdjustmentPromptContext) {
    return this.generate(
      'Suggest an easier, smaller version of this habit by scaling down the effort in suggestedTitle, choosing an equal or lighter frequency from the schema, and writing a concise one-line rationale referencing missRate and optional stressLevel or sleepHours when present.',
      habitAdjustmentPromptContextSchema.parse(ctx),
      habitAdjustmentOutputSchema,
    );
  }

  generateProgramInsight(ctx: ProgramInsightPromptContext) {
    return this.generate(
      'Summarize organization trends as exactly three concise Markdown bullet points, each starting with "- ". ' +
        'The metrics mean: activeMemberCount = members who checked in during the last 7 days; ' +
        'participationRate = percent of members who were active in the last 7 days; ' +
        'areaCompletionRates = percent of scheduled habits completed in each life area over the last 7 days; ' +
        'completionDelta = change in overall completion across all areas combined, in percentage points, comparing the last 15 days with the 15 days before (not tied to any single area). ' +
        'Use only these metrics without recalculating them. Do not infer individual behavior.',
      programInsightPromptContextSchema.parse(ctx),
      programInsightOutputSchema,
    );
  }

  generateGoalDraftHabits(ctx: GoalDraftPromptContext) {
    return this.generate(
      'Propose exactly habitCount concrete, sustainable, coach-assignable habits to achieve goalTitle (using goalDescription if present). ' +
        'Choose lifeAreaKey only from availableLifeAreas. Use concise action titles and realistic frequencies.',
      goalDraftPromptContextSchema.parse(ctx),
      goalDraftOutputSchema,
    );
  }

  private async generate<T>(
    instruction: string,
    context: unknown,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const format = z.toJSONSchema(schema);
    const body = ollamaChatRequestSchema.parse({
      model: this.config.getOrThrow<string>('OLLAMA_MODEL'),
      stream: false,
      think: false,
      format,
      options: { temperature: 0.3, num_predict: 2048 },
      messages: buildCoachPrompt(instruction, context, format),
    });
    const baseUrl = this.config
      .getOrThrow<string>('OLLAMA_BASE_URL')
      .replace(/\/$/, '');
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(
        this.config.getOrThrow<number>('OLLAMA_TIMEOUT_MS'),
      ),
    });
    if (!response.ok)
      throw new Error(
        `Ollama returned HTTP ${response.status}; check the configured model and server`,
      );
    const result = ollamaChatResponseSchema.parse(await response.json());
    const output = schema.parse(JSON.parse(result.message.content));
    this.logger.debug('Validated structured Ollama output');
    return output;
  }
}
