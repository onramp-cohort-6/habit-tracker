import { z } from 'zod';
import { dateSchema } from '../common/date.schema';
import { weeklyInsightOutputSchema } from './weekly-insight-output.schema';
import { weeklyInsightPromptContextSchema } from './weekly-insight-prompt-context.schema';

export const weeklyInsightResponseSchema = weeklyInsightOutputSchema.extend({
  id: z.uuid(),
  weekStartDate: z.iso.date(),
  metricsSnapshot: weeklyInsightPromptContextSchema,
  createdAt: dateSchema,
});
export type WeeklyInsightResponse = z.infer<typeof weeklyInsightResponseSchema>;
