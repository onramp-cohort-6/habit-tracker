import { z } from 'zod';
import { dateSchema } from '../common/date.schema';
import { frequencySchema } from '../habits/frequency.schema';
import { habitLifeAreaSummarySchema } from '../habits/habit.response';
import { adjustmentStatusSchema } from './adjustment-status.schema';

export const habitAdjustmentResponseSchema = z.object({
  id: z.uuid(),
  habitId: z.uuid(),
  habitTitle: z.string(),
  lifeArea: habitLifeAreaSummarySchema,
  suggestedTitle: z.string(),
  suggestedFrequency: frequencySchema,
  rationale: z.string(),
  missCountWindow: z.number().int().min(0),
  status: adjustmentStatusSchema,
  cooldownUntil: dateSchema.nullable(),
  requiresCoachApproval: z.boolean().optional(),
  coachId: z.uuid().nullable().optional(),
  memberId: z.uuid().optional(),
  memberName: z.string().optional(),
  createdAt: dateSchema,
  updatedAt: dateSchema,
});
export type HabitAdjustmentResponse = z.infer<
  typeof habitAdjustmentResponseSchema
>;
