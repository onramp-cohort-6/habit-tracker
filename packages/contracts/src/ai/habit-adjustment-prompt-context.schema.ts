import { z } from 'zod';
import { habitFrequencySchema } from '../habits/habit-frequency.schema';

// Provisional Y2 boundary; Jeffry finalizes this with the adjustment feature.
export const habitAdjustmentPromptContextSchema = z.strictObject({
  title: z.string().min(1).max(120),
  frequency: habitFrequencySchema,
  missedScheduledCount: z.number().int().nonnegative(),
  stressLevel: z.number().int().min(1).max(10),
  sleepHours: z.number().min(0).max(24),
});
export type HabitAdjustmentPromptContext = z.infer<
  typeof habitAdjustmentPromptContextSchema
>;
