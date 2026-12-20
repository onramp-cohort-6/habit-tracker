import { z } from 'zod';
import { lifeAreaKeySchema } from '../common/life-area-key.schema';
import { areaCompletionRatesSchema } from './area-completion-rates.schema';

export const weeklyInsightPromptContextSchema = z.strictObject({
  weekStartDate: z.iso.date(),
  areaCompletionRates: areaCompletionRatesSchema,
  weakestLifeArea: lifeAreaKeySchema,
  activeStreaks: z
    .array(
      z.strictObject({
        title: z.string().min(1).max(120),
        count: z.number().int().nonnegative(),
        unit: z.enum(['days', 'weeks']),
      }),
    )
    .max(100),
});
export type WeeklyInsightPromptContext = z.infer<
  typeof weeklyInsightPromptContextSchema
>;
