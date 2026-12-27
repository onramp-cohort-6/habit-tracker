import { z } from 'zod';
import { goalTemplateHabitInputSchema } from './goal-template-habit.schema';

export const goalTemplateUpdateRequestSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  habits: z.array(goalTemplateHabitInputSchema).min(1).max(15).optional(),
});
export type GoalTemplateUpdateRequest = z.infer<
  typeof goalTemplateUpdateRequestSchema
>;
