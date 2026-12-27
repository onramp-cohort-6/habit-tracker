import { z } from 'zod';

export const goalListRequestSchema = z.object({
  archived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  coachId: z.uuid().optional(),
  organizationId: z.uuid().optional(),
  scope: z.enum(['all', 'current']).optional().default('all'),
});
export type GoalListRequest = z.infer<typeof goalListRequestSchema>;
