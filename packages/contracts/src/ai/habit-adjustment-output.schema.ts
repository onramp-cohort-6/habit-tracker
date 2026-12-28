import { z } from 'zod';
import { frequencySchema } from '../habits/frequency.schema';

export const habitAdjustmentOutputSchema = z.strictObject({
  suggestedTitle: z.string().min(1).max(120),
  frequency: frequencySchema,
  rationale: z.string().min(1).max(400),
});
export type HabitAdjustmentOutput = z.infer<typeof habitAdjustmentOutputSchema>;
