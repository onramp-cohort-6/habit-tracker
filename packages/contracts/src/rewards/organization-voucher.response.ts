import { z } from 'zod';
import { voucherFieldsSchema } from './voucher-create.request';

/** One reward, as the company admin sees it. */
export const organizationVoucherResponseSchema = voucherFieldsSchema.extend({
  id: z.uuid(),
  /** How many can still be asked for. */
  remaining: z.number().int().min(0),
  /** Unused codes of the company. Null: we make the codes. */
  codesLeft: z.number().int().min(0).nullable(),
  createdAt: z.coerce.date(),
});
export type OrganizationVoucherResponse = z.infer<
  typeof organizationVoucherResponseSchema
>;
