import { z } from 'zod';
import { dateSchema } from '../common';
import { frequencySchema } from '../habits/frequency.schema';
import { habitLifeAreaSummarySchema } from '../habits/habit.response';

export const goalTemplateHabitResponseSchema = z
  .object({
    id: z.uuid(),
    lifeAreaId: z.uuid(),
    lifeArea: habitLifeAreaSummarySchema,
    title: z.string(),
    notes: z.string().nullable(),
    sortOrder: z.number().int().min(0),
  })
  .and(frequencySchema);
export type GoalTemplateHabitResponse = z.infer<
  typeof goalTemplateHabitResponseSchema
>;

export const goalTemplateResponseSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  coachId: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  isArchived: z.boolean(),
  createdAt: dateSchema,
  updatedAt: dateSchema,
  habits: z.array(goalTemplateHabitResponseSchema),
});
export type GoalTemplateResponse = z.infer<typeof goalTemplateResponseSchema>;
