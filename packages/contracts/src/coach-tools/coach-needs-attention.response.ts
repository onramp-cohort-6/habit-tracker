import { z } from 'zod';
import { coachRosterMemberResponseSchema } from './coach-roster-member.response';

export const coachNeedsAttentionResponseSchema = z.object({
  members: z.array(coachRosterMemberResponseSchema),
  pendingAdjustmentsCount: z.number().int().min(0),
});
export type CoachNeedsAttentionResponse = z.infer<
  typeof coachNeedsAttentionResponseSchema
>;
