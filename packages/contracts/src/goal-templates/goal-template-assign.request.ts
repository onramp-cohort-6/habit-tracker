import { z } from 'zod';

export const goalTemplateAssignRequestSchema = z.object({
  memberIds: z.array(z.uuid()).min(1).max(50),
  titleOverride: z.string().trim().min(2).max(120).optional(),
  descriptionOverride: z.string().trim().max(500).nullable().optional(),
});
export type GoalTemplateAssignRequest = z.infer<
  typeof goalTemplateAssignRequestSchema
>;
