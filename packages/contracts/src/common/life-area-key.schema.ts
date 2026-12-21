import { z } from 'zod';

export const lifeAreaKeySchema = z.enum([
  'career',
  'health',
  'social',
  'learning',
]);
export type LifeAreaKey = z.infer<typeof lifeAreaKeySchema>;
