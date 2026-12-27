import { z } from 'zod';
import { isoDateStringSchema } from '../common';
import { frequencySchema, habitLifeAreaSummarySchema } from '../habits';
import { organizationTypeSchema } from '../organizations/organization-type.schema';
import { checkInStatusSchema } from './check-in-status.schema';

export const dailyHabitCheckInItemSchema = z
  .object({
    habitId: z.uuid(),
    organizationId: z.uuid(),
    organizationName: z.string(),
    organizationType: organizationTypeSchema,
    lifeAreaId: z.uuid(),
    goalId: z.uuid().nullable(),
    goalTitle: z.string().nullable(),
    coachId: z.uuid().nullable(),
    coachName: z.string().nullable(),
    title: z.string(),
    notes: z.string().nullable(),
    parentHabitId: z.uuid().nullable(),
    status: checkInStatusSchema.nullable(),
    note: z.string().nullable(),
    currentStreak: z.number().int().min(0),
  })
  .and(frequencySchema);
export type DailyHabitCheckInItem = z.infer<typeof dailyHabitCheckInItemSchema>;

export const checkInLifeAreaGroupSchema = z.object({
  lifeArea: habitLifeAreaSummarySchema,
  completedCount: z.number().int().min(0),
  scheduledCount: z.number().int().min(0),
  habits: z.array(dailyHabitCheckInItemSchema),
});
export type CheckInLifeAreaGroup = z.infer<typeof checkInLifeAreaGroupSchema>;

export const checkInsForDayResponseSchema = z.object({
  date: isoDateStringSchema,
  totalCompleted: z.number().int().min(0),
  totalScheduled: z.number().int().min(0),
  groups: z.array(checkInLifeAreaGroupSchema),
});
export type CheckInsForDayResponse = z.infer<
  typeof checkInsForDayResponseSchema
>;
