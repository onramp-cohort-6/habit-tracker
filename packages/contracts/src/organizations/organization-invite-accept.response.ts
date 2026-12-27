import { z } from 'zod';
import { membershipResponseSchema } from '../memberships/membership.response';
import { userResponseSchema } from '../users/user.response';

export const organizationInviteAcceptResponseSchema = z.object({
  membership: membershipResponseSchema,
  user: userResponseSchema,
});
export type OrganizationInviteAcceptResponse = z.infer<
  typeof organizationInviteAcceptResponseSchema
>;
