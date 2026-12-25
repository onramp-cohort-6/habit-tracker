import { z } from 'zod';
import { aiJobResponseSchema } from './ai-job.response';

export const weeklyInsightRefreshResponseSchema = z.strictObject({
  job: aiJobResponseSchema,
});
export type WeeklyInsightRefreshResponse = z.infer<
  typeof weeklyInsightRefreshResponseSchema
>;
