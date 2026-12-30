import { z } from 'zod';
import { voucherRequestStatusSchema } from './voucher-request-status.schema';

export const organizationVoucherRequestListRequestSchema = z.object({
  status: voucherRequestStatusSchema.optional(),
});
export type OrganizationVoucherRequestListRequest = z.infer<
  typeof organizationVoucherRequestListRequestSchema
>;
