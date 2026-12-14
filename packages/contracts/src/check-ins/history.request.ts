import { z } from 'zod';
import { isoDateStringSchema } from '../common';

const MS_PER_DAY = 86_400_000;
const MAX_HISTORY_DAYS = 92;

export const historyRequestSchema = z
  .object({
    from: isoDateStringSchema,
    to: isoDateStringSchema,
  })
  .superRefine((value, ctx) => {
    if (value.from > value.to) {
      ctx.addIssue({
        code: 'custom',
        path: ['from'],
        message: 'from must be on or before to',
      });
      return;
    }

    const fromMs = Date.parse(`${value.from}T00:00:00.000Z`);
    const toMs = Date.parse(`${value.to}T00:00:00.000Z`);
    const inclusiveDays = Math.floor((toMs - fromMs) / MS_PER_DAY) + 1;

    if (inclusiveDays > MAX_HISTORY_DAYS) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: `Date range cannot exceed ${MAX_HISTORY_DAYS} days`,
      });
    }
  });
export type HistoryRequest = z.infer<typeof historyRequestSchema>;
