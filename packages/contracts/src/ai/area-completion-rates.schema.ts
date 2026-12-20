import { z } from 'zod';
import { lifeAreaKeySchema } from '../common/life-area-key.schema';

export const areaCompletionRatesSchema = z.record(
  lifeAreaKeySchema,
  z.number().min(0).max(100),
);
export type AreaCompletionRates = z.infer<typeof areaCompletionRatesSchema>;
