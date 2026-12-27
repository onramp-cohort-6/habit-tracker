import { z } from 'zod';
import { aiJobStatusSchema } from '../ai/ai-job-status.schema';
import { aiJobTypeSchema } from '../ai/ai-job-type.schema';
import { goalDraftHabitResponseSchema } from './goal-draft-habit.response';

export const goalDraftJobResponseSchema = z.object({
  job: z.object({
    id: z.uuid(),
    jobType: aiJobTypeSchema,
    status: aiJobStatusSchema,
    lastError: z.string().nullable(),
  }),
  habits: z.array(goalDraftHabitResponseSchema).nullable(),
});
export type GoalDraftJobResponse = z.infer<typeof goalDraftJobResponseSchema>;
