import { z } from 'zod';

export const recommendationStatusSchema = z.enum([
  'PENDING',
  'ACCEPTED',
  'DISMISSED',
  'SUPERSEDED',
]);
export type RecommendationStatus = z.infer<typeof recommendationStatusSchema>;
