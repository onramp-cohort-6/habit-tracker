import { z } from 'zod';

// Request for PATCH /life-areas/:id/archive; false restores the area
export const lifeAreaArchiveRequestSchema = z.object({
  isArchived: z.boolean(),
});
export type LifeAreaArchiveRequest = z.infer<
  typeof lifeAreaArchiveRequestSchema
>;
