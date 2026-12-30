import { z } from 'zod';

/** What the browser gives: `subscription.toJSON()`. */
export const pushDeviceCreateRequestSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2048),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}={0,2}$/),
  }),
});
export type PushDeviceCreateRequest = z.infer<
  typeof pushDeviceCreateRequestSchema
>;
