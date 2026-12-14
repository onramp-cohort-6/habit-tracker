import { z } from 'zod';

export const frequencyTypeSchema = z.enum([
  'DAILY',
  'WEEKDAYS',
  'CUSTOM_DAYS',
  'X_PER_WEEK',
]);
export type FrequencyType = z.infer<typeof frequencyTypeSchema>;

// ISO weekday: 1 = Monday .. 7 = Sunday
export const isoWeekdaySchema = z.number().int().min(1).max(7);
export type IsoWeekday = z.infer<typeof isoWeekdaySchema>;

export const customDaysConfigSchema = z.object({
  days: z
    .array(isoWeekdaySchema)
    .min(1, 'Select at least one day')
    .max(7, 'Cannot select more than 7 days')
    .refine((days) => new Set(days).size === days.length, {
      message: 'Days must be unique',
    }),
});
export type CustomDaysConfig = z.infer<typeof customDaysConfigSchema>;

export const xPerWeekConfigSchema = z.object({
  target: z.number().int().min(1).max(7),
});
export type XPerWeekConfig = z.infer<typeof xPerWeekConfigSchema>;

export const frequencySchema = z.discriminatedUnion('frequencyType', [
  z.object({
    frequencyType: z.literal('DAILY'),
    frequencyConfig: z.null().optional(),
  }),
  z.object({
    frequencyType: z.literal('WEEKDAYS'),
    frequencyConfig: z.null().optional(),
  }),
  z.object({
    frequencyType: z.literal('CUSTOM_DAYS'),
    frequencyConfig: customDaysConfigSchema,
  }),
  z.object({
    frequencyType: z.literal('X_PER_WEEK'),
    frequencyConfig: xPerWeekConfigSchema,
  }),
]);
export type Frequency = z.infer<typeof frequencySchema>;
