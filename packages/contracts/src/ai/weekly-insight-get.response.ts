import { z } from 'zod';
import { aiJobResponseSchema } from './ai-job.response';
import { weeklyInsightResponseSchema } from './weekly-insight.response';

export const weeklyInsightGetResponseSchema = z.strictObject({
  weekStartDate: z.iso.date(),
  insight: weeklyInsightResponseSchema.nullable(),
  latestJob: aiJobResponseSchema.nullable(),
});
export type WeeklyInsightGetResponse = z.infer<
  typeof weeklyInsightGetResponseSchema
>;
