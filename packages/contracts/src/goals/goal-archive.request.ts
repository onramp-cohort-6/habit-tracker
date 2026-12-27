import { z } from 'zod';

export const goalArchiveRequestSchema = z.object({
  isArchived: z.boolean(),
});
export type GoalArchiveRequest = z.infer<typeof goalArchiveRequestSchema>;
