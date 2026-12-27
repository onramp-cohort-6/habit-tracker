import { z } from 'zod';
import { lifeAreaKeySchema } from '../common/life-area-key.schema';

export const goalDraftPromptContextSchema = z.object({
  goalTitle: z.string().trim().min(2).max(120),
  goalDescription: z.string().trim().max(500).nullable(),
  habitCount: z.number().int().min(2).max(6),
  availableLifeAreas: z.array(lifeAreaKeySchema).min(1),
});
export type GoalDraftPromptContext = z.infer<
  typeof goalDraftPromptContextSchema
>;
