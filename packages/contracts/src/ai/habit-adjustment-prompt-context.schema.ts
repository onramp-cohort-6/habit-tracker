import { z } from 'zod';
import { habitFrequencySchema } from '../habits/habit-frequency.schema';

export const habitAdjustmentPromptContextSchema = z.strictObject({
  title: z.string().min(1).max(120),
  frequency: habitFrequencySchema,
  missedScheduledCount: z.number().int().nonnegative(),
  missRate: z.number().int().min(0).max(100),
  stressLevel: z.number().int().min(1).max(10).nullable(),
  sleepHours: z.number().min(0).max(24).nullable(),
});
export type HabitAdjustmentPromptContext = z.infer<
  typeof habitAdjustmentPromptContextSchema
>;
