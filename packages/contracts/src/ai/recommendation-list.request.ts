import { z } from 'zod';

export const recommendationListRequestSchema = z.strictObject({
  lifeAreaId: z.uuid().optional(),
});
export type RecommendationListRequest = z.infer<
  typeof recommendationListRequestSchema
>;
