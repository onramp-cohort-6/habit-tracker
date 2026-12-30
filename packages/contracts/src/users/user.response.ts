import { z } from 'zod';
import { userRoleSchema } from './user-role.schema';
import { sidebarColorSchema } from './sidebar-color.schema';
import { userOrganizationResponseSchema } from './user-organization.response';
import { membershipResponseSchema } from '../memberships/membership.response';

// Response from /auth/me endpoint
export const userResponseSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  role: userRoleSchema,
  organizationId: z.uuid().nullable(),
  // null for SUPER_ADMIN users, who belong to no organization
  organization: userOrganizationResponseSchema.nullable(),
  memberships: z.array(membershipResponseSchema),
  isConfirmed: z.boolean(),
  onboardingCompleted: z.boolean(),
  timezone: z.string(),
  sidebarColor: sidebarColorSchema,
});
export type UserResponse = z.infer<typeof userResponseSchema>;
