import { z } from 'zod';
import { coachRosterMemberResponseSchema } from './coach-roster-member.response';

export const coachMemberListResponseSchema = z.object({
  members: z.array(coachRosterMemberResponseSchema),
  needsAttention: z.array(coachRosterMemberResponseSchema),
});
export type CoachMemberListResponse = z.infer<
  typeof coachMemberListResponseSchema
>;
