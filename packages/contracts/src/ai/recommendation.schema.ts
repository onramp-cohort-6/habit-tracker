import { z } from 'zod';
import { habitFrequencySchema } from '../habits/habit-frequency.schema';

export const recommendationSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  rationale: z.string().trim().min(1).max(400),
  frequency: habitFrequencySchema,
});
export type Recommendation = z.infer<typeof recommendationSchema>;
