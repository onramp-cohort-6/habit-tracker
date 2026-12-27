import { z } from 'zod';
import { dateSchema } from '../common';
import { organizationTypeSchema } from '../organizations/organization-type.schema';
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
    organizationName: z.string().optional(),
    organizationType: organizationTypeSchema.optional(),
    userId: z.uuid(),
    lifeAreaId: z.uuid(),
    goalId: z.uuid().nullable(),
    goalTitle: z.string().nullable().optional(),
    coachId: z.uuid().nullable(),
    coachName: z.string().nullable().optional(),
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
