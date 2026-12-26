import { z } from 'zod';

// Query string for GET /life-areas; archived=true lists the caller's archived areas
export const lifeAreaListRequestSchema = z.object({
  archived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type LifeAreaListRequest = z.infer<typeof lifeAreaListRequestSchema>;
