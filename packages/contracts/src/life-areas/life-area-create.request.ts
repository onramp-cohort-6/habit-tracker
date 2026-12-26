import { z } from 'zod';
import { LIFE_AREA_COLORS } from './life-area-colors';

// Request for POST /life-areas: a private area, visible to the caller only
export const lifeAreaCreateRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(40),
  colorHex: z.enum(LIFE_AREA_COLORS),
});
export type LifeAreaCreateRequest = z.infer<typeof lifeAreaCreateRequestSchema>;
