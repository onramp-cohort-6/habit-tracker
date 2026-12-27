import { z } from 'zod';

export const goalProgressSchema = z.object({
  linkedHabitsCount: z.number().int().min(0),
  activeHabitsCount: z.number().int().min(0),
  completedTodayCount: z.number().int().min(0),
  scheduledTodayCount: z.number().int().min(0),
  weeklyCompletionRate: z.number().int().min(0).max(100),
  totalCheckInsLast7Days: z.number().int().min(0),
});
export type GoalProgress = z.infer<typeof goalProgressSchema>;
