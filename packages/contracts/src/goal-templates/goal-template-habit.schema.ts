import { z } from 'zod';
import { frequencySchema } from '../habits/frequency.schema';

export const goalTemplateHabitInputSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    notes: z.string().trim().max(500).nullable().optional(),
    lifeAreaId: z.uuid(),
  })
  .and(frequencySchema);
export type GoalTemplateHabitInput = z.infer<
  typeof goalTemplateHabitInputSchema
>;
