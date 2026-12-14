import { z } from 'zod';
import { checkInStatusSchema } from './check-in-status.schema';

// Null status clears an existing check-in for the target date
export const checkInUpsertRequestSchema = z.object({
  status: checkInStatusSchema.nullable(),
  note: z.string().trim().max(500).nullable().optional(),
});
export type CheckInUpsertRequest = z.infer<typeof checkInUpsertRequestSchema>;
