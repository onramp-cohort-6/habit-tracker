import { z } from 'zod';
import { dateSchema } from '../common';
import { frequencySchema } from './frequency.schema';

export const habitLifeAreaSummarySchema = z.object({
  id: z.uuid(),
  key: z.string().nullable(),
  name: z.string(),
  colorHex: z.string(),
  sortOrder: z.number().int(),
});
export type HabitLifeAreaSummary = z.infer<typeof habitLifeAreaSummarySchema>;

export const habitResponseSchema = z
  .object({
    id: z.uuid(),
    organizationId: z.uuid(),
    userId: z.uuid(),
    lifeAreaId: z.uuid(),
    goalId: z.uuid().nullable(),
    coachId: z.uuid().nullable(),
    title: z.string(),
    notes: z.string().nullable(),
    isArchived: z.boolean(),
    parentHabitId: z.uuid().nullable(),
    createdAt: dateSchema,
    updatedAt: dateSchema,
    lifeArea: habitLifeAreaSummarySchema.optional(),
    currentStreak: z.number().int().min(0).optional(),
  })
  .and(frequencySchema);
export type HabitResponse = z.infer<typeof habitResponseSchema>;
