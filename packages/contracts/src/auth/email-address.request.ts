import { z } from 'zod';

// Request for POST /auth/email/resend and POST /auth/password/forgot
export const emailAddressRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
});
export type EmailAddressRequest = z.infer<typeof emailAddressRequestSchema>;
