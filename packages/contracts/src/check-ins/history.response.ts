import { z } from 'zod';
import { isoDateStringSchema } from '../common';

export const historyDaySummarySchema = z.object({
  date: isoDateStringSchema,
  completedCount: z.number().int().min(0),
  skippedCount: z.number().int().min(0),
  scheduledCount: z.number().int().min(0),
  completionRate: z.number().min(0).max(100),
});
export type HistoryDaySummary = z.infer<typeof historyDaySummarySchema>;

export const historyResponseSchema = z.object({
  from: isoDateStringSchema,
  to: isoDateStringSchema,
  days: z.array(historyDaySummarySchema),
});
export type HistoryResponse = z.infer<typeof historyResponseSchema>;
