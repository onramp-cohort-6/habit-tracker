import { z } from 'zod';
import { newPasswordSchema } from './password.schema';

// Request for POST /auth/password/reset. The emailed link opens the web page
// /auth/reset?token=<token>.
export const passwordResetRequestSchema = z.object({
  token: z.string().min(1, 'Token is required'),
  password: newPasswordSchema,
});
export type PasswordResetRequest = z.infer<typeof passwordResetRequestSchema>;
