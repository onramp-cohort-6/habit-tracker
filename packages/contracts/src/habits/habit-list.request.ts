import { z } from 'zod';

// Query string for GET /habits?archived=false&lifeAreaId=&q=
export const habitListRequestSchema = z.object({
  archived: z.preprocess((val) => {
    if (val === '' || val === undefined) return undefined;
    if (val === 'true') return true;
    if (val === 'false') return false;
    return val;
  }, z.boolean().default(false)),
  lifeAreaId: z.preprocess(
    (val) => (val === '' ? undefined : val),
    z.uuid().optional(),
  ),
  q: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.string().trim().max(120).optional(),
  ),
});
export type HabitListRequest = z.infer<typeof habitListRequestSchema>;
