import { z } from 'zod';
import { goalResponseSchema } from './goal.response';

export const goalListResponseSchema = z.object({
  goals: z.array(goalResponseSchema),
});
export type GoalListResponse = z.infer<typeof goalListResponseSchema>;
