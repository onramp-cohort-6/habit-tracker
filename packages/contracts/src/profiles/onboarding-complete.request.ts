import { z } from 'zod';
import { isoDateStringSchema } from '../common/iso-date-string.schema';
import { timezoneSchema } from '../common/timezone.schema';

export const onboardingCompleteRequestSchema = z.strictObject({
  dateOfBirth: isoDateStringSchema.refine(
    (date) => date <= new Date().toISOString().slice(0, 10),
    'Date of birth cannot be in the future',
  ),
  jobTitle: z.string().trim().min(1).max(120),
  goals: z.array(z.string().trim().min(1).max(200)).min(1).max(10),
  stressLevel: z.number().int().min(1).max(10),
  sleepHours: z.number().min(0).max(24).multipleOf(0.01),
  timezone: timezoneSchema,
  bio: z.string().trim().max(2000).nullable().optional(),
  phoneNumber: z.string().trim().max(40).nullable().optional(),
});
export type OnboardingCompleteRequest = z.infer<
  typeof onboardingCompleteRequestSchema
>;
