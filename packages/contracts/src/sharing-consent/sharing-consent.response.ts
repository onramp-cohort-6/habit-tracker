import { z } from 'zod';
import { dateSchema } from '../common';
import { sharingScopeSchema } from './sharing-scope.schema';
import { coachSharingConsentSchema } from './coach-sharing-consent.response';

// Response from GET and PUT /profile/sharing-consent
export const sharingConsentResponseSchema = z.object({
  // Highest active scope across assigned coaches (kept for backward compatibility)
  scope: sharingScopeSchema,
  // Granted timestamp of that active consent; null when scope is NONE
  grantedAt: dateSchema.nullable(),
  // false for PERSONAL workspaces and non-members: there is nobody to share with
  canShare: z.boolean(),
  // Per-coach sharing choices for each coach assigned to the member
  coaches: z.array(coachSharingConsentSchema),
});
export type SharingConsentResponse = z.infer<
  typeof sharingConsentResponseSchema
>;
