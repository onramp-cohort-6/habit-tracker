import { z } from 'zod';
import { isoDateStringSchema } from '../common';

export const checkInsForDayRequestSchema = z.object({
  date: z.preprocess(
    (val) => (val === '' ? undefined : val),
    isoDateStringSchema.optional(),
  ),
});
export type CheckInsForDayRequest = z.infer<typeof checkInsForDayRequestSchema>;
