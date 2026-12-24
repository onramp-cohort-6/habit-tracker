import { z } from 'zod';

export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((zone) => {
    // Intl also accepts numeric offsets, which are not IANA zone identifiers.
    if (/^[+-]/.test(zone)) return false;
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }, 'Use a valid IANA timezone');
export type Timezone = z.infer<typeof timezoneSchema>;
