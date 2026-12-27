import { z } from 'zod';
import { userResponseSchema } from '../users/user.response';

export const membershipLeaveResponseSchema = z.object({
  leftOrganizationId: z.uuid(),
  archivedHabitsCount: z.number().int().min(0),
  copiedHabitsCount: z.number().int().min(0),
  user: userResponseSchema,
});
export type MembershipLeaveResponse = z.infer<
  typeof membershipLeaveResponseSchema
>;
