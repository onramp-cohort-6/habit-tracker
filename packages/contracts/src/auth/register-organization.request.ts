import { z } from 'zod';
import { newPasswordSchema } from './password.schema';

// Request for POST /auth/register-organization: creates a PENDING organization
export const registerOrganizationRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  // Optional until the register page asks for it (FE-6), as in register.request
  password: newPasswordSchema.optional(),
  organizationName: z
    .string()
    .trim()
    .min(2, 'Organisation name is required')
    .max(100),
  // Empty string is allowed so an untouched optional form field validates
  website: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]).optional(),
});
export type RegisterOrganizationRequest = z.infer<
  typeof registerOrganizationRequestSchema
>;
