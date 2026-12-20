import { z } from 'zod';
import { habitFrequencySchema } from '../habits/habit-frequency.schema';

// Provisional Y2 boundary; acceptance/cooldown behavior belongs to Jeffry's handler.
export const habitAdjustmentOutputSchema = z.strictObject({
  suggestedTitle: z.string().min(1).max(120),
  frequency: habitFrequencySchema,
  rationale: z.string().min(1).max(400),
});
export type HabitAdjustmentOutput = z.infer<typeof habitAdjustmentOutputSchema>;
