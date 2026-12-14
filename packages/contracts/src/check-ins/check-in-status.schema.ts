import { z } from 'zod';

export const checkInStatusSchema = z.enum(['COMPLETED', 'SKIPPED']);
export type CheckInStatus = z.infer<typeof checkInStatusSchema>;
