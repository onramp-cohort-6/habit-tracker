import { z } from 'zod';

// Request for POST /auth/register: personal signup, or joining an org via invite
export const registerRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  // The token from an invite link (/login?invite=<token>)
  inviteToken: z.string().trim().min(1).optional(),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;
