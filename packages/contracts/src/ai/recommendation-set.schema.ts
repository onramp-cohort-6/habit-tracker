import { z } from 'zod';
import { lifeAreaKeySchema } from '../common/life-area-key.schema';
import { recommendationSchema } from './recommendation.schema';

export const recommendationSetSchema = z.strictObject({
  recommendations: z.record(
    lifeAreaKeySchema,
    z.array(recommendationSchema).min(3).max(5),
  ),
});
export type RecommendationSet = z.infer<typeof recommendationSetSchema>;
