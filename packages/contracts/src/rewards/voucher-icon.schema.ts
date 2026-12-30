import { z } from 'zod';

/** Pictures a company can choose for a reward. The web app draws them. */
export const voucherIconSchema = z.enum([
  'GIFT',
  'BOOK',
  'GYM',
  'FOOD',
  'COFFEE',
  'DAY_OFF',
  'COURSE',
  'MOVIE',
  'TRAVEL',
  'SHOPPING',
]);
export type VoucherIcon = z.infer<typeof voucherIconSchema>;
