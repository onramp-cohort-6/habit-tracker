import { z } from 'zod';
import { dateSchema } from '../common';
import { habitResponseSchema } from '../habits/habit.response';

export const goalResponseSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  userId: z.uuid(),
  coachId: z.uuid().nullable(),
  coachName: z.string().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  isArchived: z.boolean(),
  createdAt: dateSchema,
  updatedAt: dateSchema,
  habits: z.array(habitResponseSchema),
});
export type GoalResponse = z.infer<typeof goalResponseSchema>;
