import { z } from 'zod';
import { organizationInviteResponseSchema } from './organization-invite.response';

// Response from POST /organizations/invites
export const organizationInviteCreateResponseSchema = z.object({
  invite: organizationInviteResponseSchema,
  // The only time the full link is available: copy it now
  inviteUrl: z.url(),
});
export type OrganizationInviteCreateResponse = z.infer<
  typeof organizationInviteCreateResponseSchema
>;
