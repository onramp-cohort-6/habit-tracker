import { z } from 'zod';
import { inviteTargetRoleSchema } from './invite-target-role.schema';

// Request for POST /organizations/invites
export const organizationInviteCreateRequestSchema = z.object({
  // Optional: when set, the link is emailed and only works for this address
  email: z.string().trim().toLowerCase().pipe(z.email()).optional(),
  targetRole: inviteTargetRoleSchema,
});
export type OrganizationInviteCreateRequest = z.infer<
  typeof organizationInviteCreateRequestSchema
>;
