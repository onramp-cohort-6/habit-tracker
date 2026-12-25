import { z } from 'zod';
import { isoDateStringSchema } from '../common';

export const weeklyInsightJobPayloadSchema = z.strictObject({
  weekStartDate: isoDateStringSchema,
});
export type WeeklyInsightJobPayload = z.infer<
  typeof weeklyInsightJobPayloadSchema
>;
