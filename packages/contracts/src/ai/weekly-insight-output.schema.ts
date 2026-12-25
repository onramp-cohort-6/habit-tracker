import { z } from 'zod';
import { lifeAreaKeySchema } from '../common/life-area-key.schema';

export const weeklyInsightOutputSchema = z.strictObject({
  weakestLifeArea: lifeAreaKeySchema,
  summaryParagraph: z
    .string()
    .trim()
    .min(1)
    .max(1200)
    .refine((paragraph) => {
      const sentences = [
        ...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(
          paragraph,
        ),
      ];
      return (
        !/[\r\n]/.test(paragraph) &&
        sentences.length >= 2 &&
        sentences.length <= 4
      );
    }, 'Write one paragraph of 2–4 sentences'),
});
export type WeeklyInsightOutput = z.infer<typeof weeklyInsightOutputSchema>;
