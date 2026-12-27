import { z } from 'zod';
import { sharingScopeSchema } from './sharing-scope.schema';

// Request for PUT /profile/sharing-consent. NONE revokes any active consent for that coach.
export const sharingConsentUpdateRequestSchema = z.object({
  coachId: z.uuid(),
  scope: sharingScopeSchema,
});
export type SharingConsentUpdateRequest = z.infer<
  typeof sharingConsentUpdateRequestSchema
>;
