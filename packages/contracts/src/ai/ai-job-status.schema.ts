import { z } from 'zod';

export const aiJobStatusSchema = z.enum([
  'QUEUED',
  'PROCESSING',
  'SUCCEEDED',
  'FAILED',
]);
export type AiJobStatus = z.infer<typeof aiJobStatusSchema>;
