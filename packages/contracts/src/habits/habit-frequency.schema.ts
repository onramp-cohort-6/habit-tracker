import { z } from 'zod';

// Shared by habit forms and AI suggestions; keep one frequency definition.
export const habitFrequencySchema = z.discriminatedUnion('frequencyType', [
  z.strictObject({
    frequencyType: z.literal('DAILY'),
    frequencyConfig: z.strictObject({}),
  }),
  z.strictObject({
    frequencyType: z.literal('WEEKDAYS'),
    frequencyConfig: z.strictObject({}),
  }),
  z.strictObject({
    frequencyType: z.literal('CUSTOM_DAYS'),
    frequencyConfig: z.strictObject({
      days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
    }),
  }),
  z.strictObject({
    frequencyType: z.literal('X_PER_WEEK'),
    frequencyConfig: z.strictObject({ target: z.number().int().min(1).max(7) }),
  }),
]);
export type HabitFrequency = z.infer<typeof habitFrequencySchema>;
