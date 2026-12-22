import { z } from 'zod';
import { areaCompletionRatesSchema } from './area-completion-rates.schema';

/**
 * Everything the AI sees for a Program Insight. Aggregate numbers only: no
 * member names, emails, notes or habit titles (zero PII).
 */
export const programInsightPromptContextSchema = z.strictObject({
  /** The 30-day window the numbers describe. */
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  /** Members with a check-in in the last 7 days; k-anonymity needs >= 5. */
  activeMemberCount: z.number().int().min(5),
  /** % of members active in the last 7 days. */
  participationRate: z.number().min(0).max(100),
  /** Org-wide completion % per default life area over the last 7 days. */
  areaCompletionRates: areaCompletionRatesSchema,
  /** Completion change in points: last 15 days vs. the 15 days before. */
  completionDelta: z.number().min(-100).max(100),
});
export type ProgramInsightPromptContext = z.infer<
  typeof programInsightPromptContextSchema
>;
