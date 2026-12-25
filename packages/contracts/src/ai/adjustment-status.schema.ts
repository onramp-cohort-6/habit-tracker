import { z } from 'zod';

export const adjustmentStatusSchema = z.enum([
  'PENDING',
  'ACCEPTED',
  'DISMISSED',
]);
export type AdjustmentStatus = z.infer<typeof adjustmentStatusSchema>;
