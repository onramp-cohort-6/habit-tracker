import { z } from 'zod';
import { userResponseSchema } from '../users';

// Response from POST /auth/login and POST /auth/email/confirm. Both also set
// the session cookie.
export const signInResponseSchema = z.object({
  user: userResponseSchema,
});
export type SignInResponse = z.infer<typeof signInResponseSchema>;
