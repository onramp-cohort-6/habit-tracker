import { z } from 'zod';
import { goalResponseSchema } from '../goals/goal.response';

export const goalTemplateAssignResponseSchema = z.object({
  assignedCount: z.number().int().min(0),
  goals: z.array(goalResponseSchema),
});
export type GoalTemplateAssignResponse = z.infer<
  typeof goalTemplateAssignResponseSchema
>;
