import { z } from 'zod';
import { aiJobResponseSchema } from './ai-job.response';

export const aiJobStatusListResponseSchema = z.strictObject({
  jobs: z.array(aiJobResponseSchema),
});
export type AiJobStatusListResponse = z.infer<
  typeof aiJobStatusListResponseSchema
>;
