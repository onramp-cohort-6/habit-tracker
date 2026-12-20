import { z } from 'zod';
import { areaCompletionRatesSchema } from './area-completion-rates.schema';

// Provisional Y2 boundary; Fadel finalizes aggregate metrics. No member data.
export const programInsightPromptContextSchema = z.strictObject({
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  activeMemberCount: z.number().int().min(5),
  participationRate: z.number().min(0).max(100),
  areaCompletionRates: areaCompletionRatesSchema,
  completionDelta: z.number().min(-100).max(100),
});
export type ProgramInsightPromptContext = z.infer<
  typeof programInsightPromptContextSchema
>;
