import { z } from 'zod';
import { habitResponseSchema } from '../habits/habit.response';
import { aiRecommendationResponseSchema } from './ai-recommendation.response';

export const recommendationAcceptResponseSchema = z.strictObject({
  recommendation: aiRecommendationResponseSchema,
  habit: habitResponseSchema,
});
export type RecommendationAcceptResponse = z.infer<
  typeof recommendationAcceptResponseSchema
>;
