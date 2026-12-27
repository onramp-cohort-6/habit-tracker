import { z } from 'zod';
import { goalTemplateResponseSchema } from './goal-template.response';

export const goalTemplateListResponseSchema = z.object({
  templates: z.array(goalTemplateResponseSchema),
});
export type GoalTemplateListResponse = z.infer<
  typeof goalTemplateListResponseSchema
>;
