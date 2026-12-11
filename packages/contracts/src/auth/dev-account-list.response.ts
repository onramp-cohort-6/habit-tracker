import { z } from 'zod';
import { devAccountResponseSchema } from './dev-account.response';

// Response from GET /auth/dev/accounts (development only)
export const devAccountListResponseSchema = z.object({
  data: z.array(devAccountResponseSchema),
});
export type DevAccountListResponse = z.infer<
  typeof devAccountListResponseSchema
>;
