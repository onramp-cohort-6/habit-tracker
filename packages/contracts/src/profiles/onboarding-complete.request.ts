import { z } from 'zod';
import { isoDateStringSchema } from '../common/iso-date-string.schema';
import { timezoneSchema } from '../common/timezone.schema';

export const onboardingCompleteRequestSchema = z.strictObject({
  dateOfBirth: isoDateStringSchema.refine(
    (date) => date <= new Date().toISOString().slice(0, 10),
    'Date of birth cannot be in the future',
  ),
  jobTitle: z.string().trim().min(1, 'Enter your job title').max(120),
  goals: z
    .array(z.string().trim().min(1).max(200))
    .min(1, 'Choose at least one goal')
    .max(10, 'Choose up to 10 goals'),
  stressLevel: z.number().int().min(1).max(10),
  sleepHours: z
    .number({ error: 'Enter your sleep hours' })
    .min(0, 'Sleep hours must be between 0 and 24')
    .max(24, 'Sleep hours must be between 0 and 24')
    .multipleOf(0.01, 'Use up to two decimal places'),
  timezone: timezoneSchema,
  bio: z.string().trim().max(2000).nullable().optional(),
  phoneNumber: z.string().trim().max(40).nullable().optional(),
});
export type OnboardingCompleteRequest = z.infer<
  typeof onboardingCompleteRequestSchema
>;
