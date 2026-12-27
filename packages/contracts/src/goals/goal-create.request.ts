import { z } from 'zod';

export const goalCreateRequestSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(160),
  description: z.string().trim().max(1000).nullable().optional(),
});
export type GoalCreateRequest = z.infer<typeof goalCreateRequestSchema>;
