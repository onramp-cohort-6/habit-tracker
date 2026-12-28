import { z } from 'zod';
import { frequencySchema } from '../habits/frequency.schema';

export const recommendationSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  rationale: z.string().trim().min(1).max(400),
  frequency: frequencySchema,
});
export type Recommendation = z.infer<typeof recommendationSchema>;
