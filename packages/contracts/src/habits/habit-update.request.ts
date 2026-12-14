import { z } from 'zod';
import { habitCreateRequestSchema } from './habit-create.request';

export const habitUpdateRequestSchema = habitCreateRequestSchema;
export type HabitUpdateRequest = z.infer<typeof habitUpdateRequestSchema>;
