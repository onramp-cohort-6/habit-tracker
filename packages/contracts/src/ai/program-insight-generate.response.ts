import { z } from 'zod';
import { aiJobResponseSchema } from './ai-job.response';

/** POST /ai/program-insights/generate: the queued job to poll. */
export const programInsightGenerateResponseSchema = z.object({
  job: aiJobResponseSchema,
});
export type ProgramInsightGenerateResponse = z.infer<
  typeof programInsightGenerateResponseSchema
>;
