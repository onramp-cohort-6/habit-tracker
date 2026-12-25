import { z } from 'zod';
import { dateSchema } from '../common/date.schema';
import { aiJobResponseSchema } from './ai-job.response';
import { programInsightResponseSchema } from './program-insight.response';

/**
 * GET /ai/program-insights: the newest insights first, plus the latest
 * generation request so the console can show a running or failed job and
 * when the hourly limit lets the next one start.
 */
export const programInsightListResponseSchema = z.object({
  insights: z.array(programInsightResponseSchema),
  latestJob: aiJobResponseSchema
    .extend({ createdAt: dateSchema, lastError: z.string().nullable() })
    .nullable(),
  /** Start of the next hour bucket when this hour's request is used up. */
  nextGenerationAt: dateSchema.nullable(),
});
export type ProgramInsightListResponse = z.infer<
  typeof programInsightListResponseSchema
>;
