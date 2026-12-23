import { z } from 'zod';
import { habitAdjustmentResponseSchema } from './habit-adjustment.response';

export const habitAdjustmentListResponseSchema = z.object({
  adjustments: z.array(habitAdjustmentResponseSchema),
});
export type HabitAdjustmentListResponse = z.infer<
  typeof habitAdjustmentListResponseSchema
>;
