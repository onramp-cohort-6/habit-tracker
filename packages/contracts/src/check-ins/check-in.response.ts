import { z } from 'zod';
import { dateSchema, isoDateStringSchema } from '../common';
import { checkInStatusSchema } from './check-in-status.schema';

export const checkInResponseSchema = z.object({
  id: z.uuid().nullable(),
  habitId: z.uuid(),
  checkInDate: isoDateStringSchema,
  status: checkInStatusSchema.nullable(),
  note: z.string().nullable(),
  recordedAt: dateSchema.nullable(),
  updatedAt: dateSchema.nullable(),
});
export type CheckInResponse = z.infer<typeof checkInResponseSchema>;
