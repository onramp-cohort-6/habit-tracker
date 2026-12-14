import { z } from 'zod';
import { isoDateStringSchema } from '../common';

export const heatmapIntensityLevelSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type HeatmapIntensityLevel = z.infer<typeof heatmapIntensityLevelSchema>;

export const heatmapCellSchema = z.object({
  date: isoDateStringSchema,
  completedCount: z.number().int().min(0),
  scheduledCount: z.number().int().min(0),
  intensityLevel: heatmapIntensityLevelSchema,
});
export type HeatmapCell = z.infer<typeof heatmapCellSchema>;

export const lifeAreaCompletionSchema = z.object({
  lifeAreaId: z.uuid(),
  key: z.string().nullable(),
  name: z.string(),
  colorHex: z.string(),
  sortOrder: z.number().int(),
  activeHabitCount: z.number().int().min(0),
  completedCount: z.number().int().min(0),
  scheduledCount: z.number().int().min(0),
  completionPercent: z.number().min(0).max(100),
});
export type LifeAreaCompletion = z.infer<typeof lifeAreaCompletionSchema>;

export const memberDashboardResponseSchema = z.object({
  asOfDate: isoDateStringSchema,
  overallScore: z.number().min(0).max(100),
  currentStreak: z.number().int().min(0),
  bestStreak: z.number().int().min(0),
  todayProgress: z.object({
    completed: z.number().int().min(0),
    scheduled: z.number().int().min(0),
  }),
  totalActiveHabits: z.number().int().min(0),
  lifeAreaCompletions: z.array(lifeAreaCompletionSchema),
  heatmap: z.array(heatmapCellSchema),
});
export type MemberDashboardResponse = z.infer<
  typeof memberDashboardResponseSchema
>;
