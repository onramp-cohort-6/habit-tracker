import { z } from 'zod';

export const membershipLeaveRequestSchema = z.object({
  keepPersonalCopy: z.boolean().default(false),
});
export type MembershipLeaveRequest = z.infer<
  typeof membershipLeaveRequestSchema
>;
