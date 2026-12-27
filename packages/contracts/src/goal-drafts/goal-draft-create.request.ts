import { z } from 'zod';

export const goalDraftCreateRequestSchema = z.object({
  goalTitle: z.string().trim().min(2).max(120),
  goalDescription: z.string().trim().max(500).nullable().optional(),
  habitCount: z.number().int().min(2).max(6).default(3),
});
export type GoalDraftCreateRequest = z.infer<
  typeof goalDraftCreateRequestSchema
>;
