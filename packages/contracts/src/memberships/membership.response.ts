import { z } from 'zod';
import { userRoleSchema } from '../users/user-role.schema';
import { userOrganizationResponseSchema } from '../users/user-organization.response';
import { membershipStatusSchema } from './membership-status.schema';

export const membershipResponseSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  role: userRoleSchema,
  status: membershipStatusSchema,
  joinedAt: z.coerce.date(),
  leftAt: z.coerce.date().nullable(),
  organization: userOrganizationResponseSchema,
});
export type MembershipResponse = z.infer<typeof membershipResponseSchema>;
