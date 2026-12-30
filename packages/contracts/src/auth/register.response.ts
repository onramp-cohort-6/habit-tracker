import { z } from 'zod';

// Response from POST /auth/register and POST /auth/register-organization.
// A link has been emailed: a confirm link when a password was chosen, otherwise a
// magic link. The account is confirmed when it is used.
export const registerResponseSchema = z.object({
  success: z.boolean(),
});
export type RegisterResponse = z.infer<typeof registerResponseSchema>;
