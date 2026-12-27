import { z } from 'zod';
import { dateSchema } from '../common';
import { inviteTargetRoleSchema } from './invite-target-role.schema';

export const organizationInviteStatusSchema = z.enum([
  'PENDING',
  'ACCEPTED',
  'EXPIRED',
]);
export type OrganizationInviteStatus = z.infer<
  typeof organizationInviteStatusSchema
>;

// One invite as listed in the Team Invites tab. The link itself is never
// listed: only its hash is stored, so it is shown once, on creation.
export const organizationInviteResponseSchema = z.object({
  id: z.uuid(),
  email: z.email().nullable(),
  targetRole: inviteTargetRoleSchema,
  coachId: z.uuid().nullable(),
  status: organizationInviteStatusSchema,
  expiresAt: dateSchema,
  acceptedAt: dateSchema.nullable(),
  createdAt: dateSchema,
});
export type OrganizationInviteResponse = z.infer<
  typeof organizationInviteResponseSchema
>;
