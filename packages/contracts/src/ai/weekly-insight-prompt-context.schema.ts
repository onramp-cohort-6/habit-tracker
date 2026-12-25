import { z } from 'zod';
import { lifeAreaKeySchema } from '../common/life-area-key.schema';
import { areaCompletionRatesSchema } from './area-completion-rates.schema';

export const weeklyInsightPromptContextSchema = z.strictObject({
  weekStartDate: z.iso.date(),
  periodStart: z.iso.date(),
  periodEnd: z.iso.date(),
  areaCompletionRates: areaCompletionRatesSchema,
  weakestLifeArea: lifeAreaKeySchema,
  activeStreaks: z
    .array(
      z.strictObject({
        lifeArea: lifeAreaKeySchema,
        count: z.number().int().positive(),
        unit: z.enum(['days', 'weeks']),
      }),
    )
    .max(8),
});
export type WeeklyInsightPromptContext = z.infer<
  typeof weeklyInsightPromptContextSchema
>;
