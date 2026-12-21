import { z } from 'zod';
import { recommendationSchema } from './recommendation.schema';

const areaRecommendations = z.array(recommendationSchema).min(3).max(5);

export const recommendationSetSchema = z.strictObject({
  // Explicit properties let structured generation require the named life areas.
  recommendations: z.strictObject({
    career: areaRecommendations,
    health: areaRecommendations,
    social: areaRecommendations,
    learning: areaRecommendations,
  }),
});
export type RecommendationSet = z.infer<typeof recommendationSetSchema>;
