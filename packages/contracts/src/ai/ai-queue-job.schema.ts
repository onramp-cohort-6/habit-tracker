import { z } from 'zod';

// Redis carries references only; prompt payloads stay in PostgreSQL.
export const aiQueueJobSchema = z.strictObject({
  aiJobId: z.uuid(),
  organizationId: z.uuid(),
});
export type AiQueueJob = z.infer<typeof aiQueueJobSchema>;
