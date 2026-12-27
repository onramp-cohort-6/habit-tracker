import { z } from 'zod';

export const goalUpdateRequestSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(160).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((v) => v.title !== undefined || v.description !== undefined, {
    message: 'Provide at least one field to update',
  });
export type GoalUpdateRequest = z.infer<typeof goalUpdateRequestSchema>;
