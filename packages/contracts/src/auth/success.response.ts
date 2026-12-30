import { z } from 'zod';

// Response from POST /auth/email/resend and POST /auth/password/{forgot,reset,change}.
// Resend and forgot answer the same whether the account exists or not.
export const authSuccessResponseSchema = z.object({
  success: z.boolean(),
});
export type AuthSuccessResponse = z.infer<typeof authSuccessResponseSchema>;
