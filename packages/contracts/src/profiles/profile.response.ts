import { z } from 'zod';
import { isoDateStringSchema } from '../common/iso-date-string.schema';
import { timezoneSchema } from '../common/timezone.schema';

// Unfinished accounts can have no profile yet; GET returns these nullable fields.
export const profileResponseSchema = z.strictObject({
  dateOfBirth: isoDateStringSchema.nullable(),
  jobTitle: z.string().nullable(),
  goals: z.array(z.string()),
  stressLevel: z.number().int().min(1).max(10).nullable(),
  sleepHours: z.number().min(0).max(24).nullable(),
  timezone: timezoneSchema,
  bio: z.string().nullable(),
  phoneNumber: z.string().nullable(),
  onboardingCompleted: z.boolean(),
});
export type ProfileResponse = z.infer<typeof profileResponseSchema>;
