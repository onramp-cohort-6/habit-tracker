import { z } from 'zod';
import { userOrganizationResponseSchema } from '../users/user-organization.response';
import { userRoleSchema } from '../users/user-role.schema';

// A seeded demo account offered by the development-only quick sign-in
export const devAccountResponseSchema = z.object({
  email: z.email(),
  name: z.string(),
  role: userRoleSchema,
  organization: userOrganizationResponseSchema.nullable(),
});
export type DevAccountResponse = z.infer<typeof devAccountResponseSchema>;
