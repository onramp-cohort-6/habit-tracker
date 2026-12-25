import { z } from 'zod';
import { dateSchema } from '../common/date.schema';
import { aiJobResponseSchema } from './ai-job.response';

export const recommendationRefreshResponseSchema = z.strictObject({
  job: aiJobResponseSchema,
  nextRefreshAt: dateSchema,
});
export type RecommendationRefreshResponse = z.infer<
  typeof recommendationRefreshResponseSchema
>;
