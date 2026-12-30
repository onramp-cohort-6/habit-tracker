import { z } from 'zod';

/** Null: phone notifications are off here, so hide the feature. */
export const pushPublicKeyResponseSchema = z.object({
  publicKey: z.string().nullable(),
});
export type PushPublicKeyResponse = z.infer<typeof pushPublicKeyResponseSchema>;
