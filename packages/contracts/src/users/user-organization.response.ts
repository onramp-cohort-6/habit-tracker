import { z } from 'zod';
import { organizationStatusSchema } from '../organizations/organization-status.schema';
import { organizationTypeSchema } from '../organizations/organization-type.schema';

// The caller's organization, as embedded in UserResponse
export const userOrganizationResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  type: organizationTypeSchema,
  status: organizationStatusSchema,
});
export type UserOrganizationResponse = z.infer<
  typeof userOrganizationResponseSchema
>;
