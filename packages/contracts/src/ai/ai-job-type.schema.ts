import { z } from 'zod';

export const aiJobTypeSchema = z.enum([
  'RECOMMENDATIONS',
  'WEEKLY_INSIGHT',
  'HABIT_ADJUSTMENT',
  'PROGRAM_INSIGHT',
  'GOAL_DRAFT_HABITS',
]);
export type AiJobType = z.infer<typeof aiJobTypeSchema>;
