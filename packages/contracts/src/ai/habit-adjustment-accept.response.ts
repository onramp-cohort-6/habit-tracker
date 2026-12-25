import { z } from 'zod';
import { habitResponseSchema } from '../habits/habit.response';
import { habitAdjustmentResponseSchema } from './habit-adjustment.response';

export const habitAdjustmentAcceptResponseSchema = z.object({
  adjustment: habitAdjustmentResponseSchema,
  habit: habitResponseSchema,
});
export type HabitAdjustmentAcceptResponse = z.infer<
  typeof habitAdjustmentAcceptResponseSchema
>;
