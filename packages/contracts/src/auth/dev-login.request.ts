import { z } from 'zod';

// Request for POST /auth/dev/login (development only): signs in a demo account
export const devLoginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
});
export type DevLoginRequest = z.infer<typeof devLoginRequestSchema>;
