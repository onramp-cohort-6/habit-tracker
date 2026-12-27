import { z } from 'zod';

export const organizationInviteAcceptRequestSchema = z.object({
  inviteToken: z.string().trim().min(1, 'Invite token is required'),
});
export type OrganizationInviteAcceptRequest = z.infer<
  typeof organizationInviteAcceptRequestSchema
>;
