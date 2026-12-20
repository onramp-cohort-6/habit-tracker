import { z } from 'zod';

export const habitArchiveRequestSchema = z.object({
  isArchived: z.boolean(),
});
export type HabitArchiveRequest = z.infer<typeof habitArchiveRequestSchema>;
