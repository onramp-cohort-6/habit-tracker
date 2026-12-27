import { z } from 'zod';

export const membershipStatusSchema = z.enum(['ACTIVE', 'LEFT']);
export type MembershipStatus = z.infer<typeof membershipStatusSchema>;
