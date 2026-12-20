import { z } from 'zod';

export const aiJobTypeSchema = z.enum([
  'RECOMMENDATIONS',
  'WEEKLY_INSIGHT',
  'HABIT_ADJUSTMENT',
  'PROGRAM_INSIGHT',
]);
export type AiJobType = z.infer<typeof aiJobTypeSchema>;
