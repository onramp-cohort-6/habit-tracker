import { z } from 'zod';
import { profileResponseSchema } from './profile.response';

export const profileUpdateResponseSchema = z.strictObject({
  profile: profileResponseSchema,
  refreshQueued: z.boolean(),
});
export type ProfileUpdateResponse = z.infer<typeof profileUpdateResponseSchema>;
