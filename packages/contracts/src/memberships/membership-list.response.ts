import { z } from 'zod';
import { membershipResponseSchema } from './membership.response';

export const membershipListResponseSchema = z.object({
  activeOrganizationId: z.uuid().nullable(),
  memberships: z.array(membershipResponseSchema),
});
export type MembershipListResponse = z.infer<
  typeof membershipListResponseSchema
>;
