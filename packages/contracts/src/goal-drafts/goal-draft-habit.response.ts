import { z } from 'zod';
import { lifeAreaKeySchema } from '../common/life-area-key.schema';
import { frequencySchema } from '../habits/frequency.schema';

export const goalDraftHabitResponseSchema = z
  .object({
    title: z.string().trim().min(2).max(120),
    rationale: z.string(),
    lifeAreaKey: lifeAreaKeySchema,
    lifeAreaId: z.uuid(),
  })
  .and(frequencySchema);
export type GoalDraftHabitResponse = z.infer<
  typeof goalDraftHabitResponseSchema
>;
