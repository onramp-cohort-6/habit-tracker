import { z } from 'zod';
import { organizationInviteResponseSchema } from './organization-invite.response';

// Response from GET /organizations/invites (caller's organization only)
export const organizationInviteListResponseSchema = z.object({
  invites: z.array(organizationInviteResponseSchema),
});
export type OrganizationInviteListResponse = z.infer<
  typeof organizationInviteListResponseSchema
>;
