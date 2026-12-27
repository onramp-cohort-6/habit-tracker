import { z } from 'zod';
import { goalResponseSchema } from './goal.response';

export const goalMutationResponseSchema = z.object({
  goal: goalResponseSchema,
  refreshQueued: z.boolean(),
});
export type GoalMutationResponse = z.infer<typeof goalMutationResponseSchema>;
