import { z } from 'zod';
import { onboardingCompleteRequestSchema } from './onboarding-complete.request';

export const profileUpdateRequestSchema = onboardingCompleteRequestSchema
  .partial()
  .refine(
    (body) => Object.values(body).some((value) => value !== undefined),
    'Provide at least one profile field',
  );
export type ProfileUpdateRequest = z.infer<typeof profileUpdateRequestSchema>;
