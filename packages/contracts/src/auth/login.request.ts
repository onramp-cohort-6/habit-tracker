import { z } from 'zod';
import { currentPasswordSchema } from './password.schema';

// Request for POST /auth/login. 401: wrong email or password. 403: the
// password is right, but the email is not confirmed yet. 429: too many tries.
export const loginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: currentPasswordSchema,
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;
