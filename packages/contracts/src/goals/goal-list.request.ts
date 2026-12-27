import { z } from 'zod';

export const goalListRequestSchema = z.object({
  archived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  coachId: z.uuid().optional(),
});
export type GoalListRequest = z.infer<typeof goalListRequestSchema>;
