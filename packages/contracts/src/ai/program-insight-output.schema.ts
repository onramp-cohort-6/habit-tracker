import { z } from 'zod';

export const programInsightOutputSchema = z.strictObject({
  summaryMarkdown: z.string().min(1).max(4000),
});
export type ProgramInsightOutput = z.infer<typeof programInsightOutputSchema>;
