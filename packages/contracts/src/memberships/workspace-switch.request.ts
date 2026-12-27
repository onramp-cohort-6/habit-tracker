import { z } from 'zod';

export const workspaceSwitchRequestSchema = z.object({
  organizationId: z.uuid(),
});
export type WorkspaceSwitchRequest = z.infer<
  typeof workspaceSwitchRequestSchema
>;
