import { z } from 'zod';
import { dateSchema } from '../common';
import { sharingScopeSchema } from '../sharing-consent/sharing-scope.schema';

export const coachRosterMemberResponseSchema = z.object({
  memberId: z.uuid(),
  name: z.string(),
  assignedAt: dateSchema,
  sharingScope: sharingScopeSchema,
  assignedGoalsCount: z.number().int().min(0),
  assignedHabitsCount: z.number().int().min(0),
  assignedCompletionRate7d: z.number().int().min(0).max(100).nullable(),
  missedDays7d: z.number().int().min(0),
  needsAttention: z.boolean(),
  attentionReason: z.string().nullable(),
  pendingAdjustmentsCount: z.number().int().min(0),
});
export type CoachRosterMemberResponse = z.infer<
  typeof coachRosterMemberResponseSchema
>;
