import { z } from 'zod';

/** Keep the id, to remove this device later. */
export const pushDeviceResponseSchema = z.object({ id: z.uuid() });
export type PushDeviceResponse = z.infer<typeof pushDeviceResponseSchema>;
