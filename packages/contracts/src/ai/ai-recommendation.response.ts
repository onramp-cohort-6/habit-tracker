import { z } from 'zod';
import { dateSchema } from '../common/date.schema';
import { frequencySchema } from '../habits/frequency.schema';
import { recommendationStatusSchema } from './recommendation-status.schema';

export const aiRecommendationResponseSchema = z.strictObject({
  id: z.uuid(),
  lifeAreaId: z.uuid(),
  title: z.string().min(1).max(120),
  rationale: z.string().min(1).max(400),
  suggestedFrequency: frequencySchema,
  status: recommendationStatusSchema,
  acceptedHabitId: z.uuid().nullable(),
  createdAt: dateSchema,
  updatedAt: dateSchema,
});
export type AiRecommendationResponse = z.infer<
  typeof aiRecommendationResponseSchema
>;
