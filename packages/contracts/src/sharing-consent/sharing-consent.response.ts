import { z } from 'zod';
import { dateSchema } from '../common';
import { sharingScopeSchema } from './sharing-scope.schema';

// Response from GET and PUT /profile/sharing-consent
export const sharingConsentResponseSchema = z.object({
  // The active scope; NONE when nothing is shared
  scope: sharingScopeSchema,
  // When the active consent was granted; null when scope is NONE
  grantedAt: dateSchema.nullable(),
  // false for PERSONAL workspaces and non-members: there is nobody to share with
  canShare: z.boolean(),
});
export type SharingConsentResponse = z.infer<
  typeof sharingConsentResponseSchema
>;
