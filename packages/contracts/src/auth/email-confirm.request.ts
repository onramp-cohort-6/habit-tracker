import { z } from 'zod';

// Request for POST /auth/email/confirm. The emailed link opens the web page
// /auth/confirm?token=<token>.
export const emailConfirmRequestSchema = z.object({
  token: z.string().min(1, 'Token is required'),
});
export type EmailConfirmRequest = z.infer<typeof emailConfirmRequestSchema>;
