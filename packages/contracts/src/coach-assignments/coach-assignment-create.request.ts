import { z } from 'zod';

export const coachAssignmentCreateRequestSchema = z.object({
  coachId: z.uuid(),
  memberId: z.uuid(),
});
export type CoachAssignmentCreateRequest = z.infer<
  typeof coachAssignmentCreateRequestSchema
>;
