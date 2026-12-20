import { z } from 'zod';
import { aiJobTypeSchema } from './ai-job-type.schema';
import { aiJobStatusSchema } from './ai-job-status.schema';

export const aiJobResponseSchema = z.strictObject({
  id: z.uuid(),
  jobType: aiJobTypeSchema,
  status: aiJobStatusSchema,
});
export type AiJobResponse = z.infer<typeof aiJobResponseSchema>;
