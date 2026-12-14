import { z } from 'zod';
import { habitResponseSchema } from './habit.response';

export const habitListResponseSchema = z.object({
  habits: z.array(habitResponseSchema),
  total: z.number().int().min(0),
});
export type HabitListResponse = z.infer<typeof habitListResponseSchema>;
