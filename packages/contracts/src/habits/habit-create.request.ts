import { z } from 'zod';
import { frequencySchema } from './frequency.schema';

export const habitCreateRequestSchema = z
  .object({
    lifeAreaId: z.uuid(),
    goalId: z.uuid().nullable().optional(),
    title: z.string().trim().min(1, 'Title is required').max(120),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .and(frequencySchema);
export type HabitCreateRequest = z.infer<typeof habitCreateRequestSchema>;
