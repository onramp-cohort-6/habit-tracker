import { z } from 'zod';
import { dateSchema } from '../common/date.schema';
import { isoDateStringSchema } from '../common/iso-date-string.schema';

/** One stored AI Program Insight: aggregate-only, never names or notes. */
export const programInsightResponseSchema = z.object({
  id: z.uuid(),
  periodStart: isoDateStringSchema,
  periodEnd: isoDateStringSchema,
  activeMemberCount: z.number().int().min(0),
  summaryMarkdown: z.string(),
  createdAt: dateSchema,
});
export type ProgramInsightResponse = z.infer<
  typeof programInsightResponseSchema
>;
