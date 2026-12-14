import { z } from 'zod';

// Calendar date string in YYYY-MM-DD format (no time or timezone offset)
export const isoDateStringSchema = z.iso.date();
export type IsoDateString = z.infer<typeof isoDateStringSchema>;
