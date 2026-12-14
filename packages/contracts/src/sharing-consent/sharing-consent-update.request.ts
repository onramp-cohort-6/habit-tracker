import { z } from 'zod';

// Request for PUT /profile/sharing-consent. NONE revokes any active consent.
export const sharingConsentUpdateRequestSchema = z.object({
  scope: z.enum(['NONE', 'SUMMARY_ONLY']),
});
export type SharingConsentUpdateRequest = z.infer<
  typeof sharingConsentUpdateRequestSchema
>;
