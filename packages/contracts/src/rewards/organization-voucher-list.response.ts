import { z } from 'zod';
import { organizationVoucherResponseSchema } from './organization-voucher.response';

export const organizationVoucherListResponseSchema = z.object({
  /** The one switch for all rewards of the company. */
  isOn: z.boolean(),
  vouchers: z.array(organizationVoucherResponseSchema),
});
export type OrganizationVoucherListResponse = z.infer<
  typeof organizationVoucherListResponseSchema
>;
