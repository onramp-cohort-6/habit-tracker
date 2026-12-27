import { z } from 'zod';
import { dateSchema } from '../common';

export const coachAssignmentResponseSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  coachId: z.uuid(),
  coachName: z.string(),
  memberId: z.uuid(),
  memberName: z.string(),
  assignedAt: dateSchema,
});
export type CoachAssignmentResponse = z.infer<
  typeof coachAssignmentResponseSchema
>;
