import { z } from 'zod';
import { lifeAreaKeySchema } from '../common/life-area-key.schema';
import { frequencySchema } from '../habits/frequency.schema';

export const goalDraftOutputItemSchema = z.object({
  title: z.string().trim().min(2).max(120),
  rationale: z.string().trim().min(4).max(300),
  lifeAreaKey: lifeAreaKeySchema,
  frequency: frequencySchema,
});

export const goalDraftOutputSchema = z.object({
  habits: z.array(goalDraftOutputItemSchema).min(1).max(6),
});
export type GoalDraftOutput = z.infer<typeof goalDraftOutputSchema>;
