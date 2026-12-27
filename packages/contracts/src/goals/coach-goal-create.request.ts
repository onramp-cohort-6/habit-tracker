import { z } from 'zod';
import { habitCreateRequestSchema } from '../habits/habit-create.request';

export const coachGoalCreateRequestSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(160),
  description: z.string().trim().max(1000).nullable().optional(),
  habits: z.array(habitCreateRequestSchema).max(20).optional(),
});
export type CoachGoalCreateRequest = z.infer<
  typeof coachGoalCreateRequestSchema
>;
