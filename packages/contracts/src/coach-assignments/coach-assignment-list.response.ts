import { z } from 'zod';
import { coachAssignmentResponseSchema } from './coach-assignment.response';

export const coachDirectoryPersonSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
});
export type CoachDirectoryPerson = z.infer<typeof coachDirectoryPersonSchema>;

export const coachAssignmentListResponseSchema = z.object({
  assignments: z.array(coachAssignmentResponseSchema),
  coaches: z.array(coachDirectoryPersonSchema),
  members: z.array(coachDirectoryPersonSchema),
});
export type CoachAssignmentListResponse = z.infer<
  typeof coachAssignmentListResponseSchema
>;
