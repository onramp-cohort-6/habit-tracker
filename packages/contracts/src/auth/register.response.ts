import { z } from 'zod';

// Response from POST /auth/register and POST /auth/register-organization.
// A magic link has been emailed; the account is confirmed when it is used.
export const registerResponseSchema = z.object({
  success: z.boolean(),
});
export type RegisterResponse = z.infer<typeof registerResponseSchema>;
