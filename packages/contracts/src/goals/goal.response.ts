import { z } from 'zod';
import { dateSchema } from '../common';
import { habitResponseSchema } from '../habits/habit.response';
import { organizationTypeSchema } from '../organizations/organization-type.schema';
import { goalProgressSchema } from './goal-progress.schema';

export const goalResponseSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  organizationName: z.string().optional(),
  organizationType: organizationTypeSchema.optional(),
  userId: z.uuid(),
  coachId: z.uuid().nullable(),
  coachName: z.string().nullable(),
  title: z.string(),
  description: z.string().nullable(),
  isArchived: z.boolean(),
  createdAt: dateSchema,
  updatedAt: dateSchema,
  habits: z.array(habitResponseSchema),
  progress: goalProgressSchema.optional(),
});
export type GoalResponse = z.infer<typeof goalResponseSchema>;
