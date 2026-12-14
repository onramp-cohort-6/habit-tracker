import { z } from 'zod';
import { dateSchema } from '../common';

export const lifeAreaResponseSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  userId: z.uuid().nullable(),
  key: z.string().nullable(),
  name: z.string(),
  colorHex: z.string(),
  sortOrder: z.number().int(),
  isDefault: z.boolean(),
  isArchived: z.boolean(),
  createdAt: dateSchema,
  updatedAt: dateSchema,
});
export type LifeAreaResponse = z.infer<typeof lifeAreaResponseSchema>;
