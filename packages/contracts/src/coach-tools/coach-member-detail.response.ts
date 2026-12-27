import { z } from 'zod';
import { dateSchema } from '../common';
import { sharingScopeSchema } from '../sharing-consent/sharing-scope.schema';
import { goalResponseSchema } from '../goals/goal.response';
import { habitResponseSchema } from '../habits/habit.response';
import { habitAdjustmentResponseSchema } from '../ai/habit-adjustment.response';
import { lifeAreaResponseSchema } from '../life-areas/life-area.response';

export const coachMemberPersonalSummarySchema = z.object({
  overallScore: z.number().min(0).max(100),
  lifeAreas: z.array(
    z.object({
      lifeAreaId: z.uuid(),
      name: z.string(),
      colorHex: z.string(),
      completionPercent: z.number().min(0).max(100),
    }),
  ),
});
export type CoachMemberPersonalSummary = z.infer<
  typeof coachMemberPersonalSummarySchema
>;

export const coachMemberDetailResponseSchema = z.object({
  member: z.object({
    id: z.uuid(),
    name: z.string(),
    assignedAt: dateSchema,
    sharingScope: sharingScopeSchema,
  }),
  assignedGoals: z.array(goalResponseSchema),
  personalSummary: coachMemberPersonalSummarySchema.nullable(),
  personalGoals: z.array(goalResponseSchema),
  personalHabits: z.array(habitResponseSchema),
  pendingAdjustments: z.array(habitAdjustmentResponseSchema),
  sharedLifeAreas: z.array(lifeAreaResponseSchema),
});
export type CoachMemberDetailResponse = z.infer<
  typeof coachMemberDetailResponseSchema
>;
