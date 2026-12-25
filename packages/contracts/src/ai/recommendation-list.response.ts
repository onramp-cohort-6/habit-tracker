import { z } from 'zod';
import { dateSchema } from '../common/date.schema';
import { lifeAreaResponseSchema } from '../life-areas/life-area.response';
import { aiJobResponseSchema } from './ai-job.response';
import { aiRecommendationResponseSchema } from './ai-recommendation.response';

export const recommendationListResponseSchema = z.strictObject({
  groups: z.array(
    z.strictObject({
      lifeArea: lifeAreaResponseSchema,
      recommendations: z.array(aiRecommendationResponseSchema),
    }),
  ),
  latestJob: aiJobResponseSchema.nullable(),
  nextRefreshAt: dateSchema.nullable(),
});
export type RecommendationListResponse = z.infer<
  typeof recommendationListResponseSchema
>;
