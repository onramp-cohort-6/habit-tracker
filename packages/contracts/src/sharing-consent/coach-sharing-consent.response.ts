import { z } from 'zod';
import { dateSchema } from '../common';
import { sharingScopeSchema } from './sharing-scope.schema';

export const coachSharingConsentSchema = z.object({
  coachId: z.uuid(),
  coachName: z.string(),
  scope: sharingScopeSchema,
  grantedAt: dateSchema.nullable(),
});
export type CoachSharingConsent = z.infer<typeof coachSharingConsentSchema>;
