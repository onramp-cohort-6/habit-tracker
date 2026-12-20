import { z } from 'zod';
import { lifeAreaKeySchema } from '../common/life-area-key.schema';

export const weeklyInsightOutputSchema = z.strictObject({
  weakestLifeArea: lifeAreaKeySchema,
  summaryParagraph: z.string().min(1).max(1200),
});
export type WeeklyInsightOutput = z.infer<typeof weeklyInsightOutputSchema>;
