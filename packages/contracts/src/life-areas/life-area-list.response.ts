import { z } from 'zod';
import { lifeAreaResponseSchema } from './life-area.response';

export const lifeAreaListResponseSchema = z.object({
  lifeAreas: z.array(lifeAreaResponseSchema),
});
export type LifeAreaListResponse = z.infer<typeof lifeAreaListResponseSchema>;
