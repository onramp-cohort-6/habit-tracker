import { z } from 'zod';
import { voucherRequestStatusSchema } from './voucher-request-status.schema';

/** What the company sees: a name and a voucher, never points or habits. */
export const organizationVoucherRequestResponseSchema = z.object({
  id: z.uuid(),
  voucherId: z.uuid(),
  title: z.string(),
  memberName: z.string(),
  status: voucherRequestStatusSchema,
  requestedAt: z.coerce.date(),
  decidedAt: z.coerce.date().nullable(),
});
export type OrganizationVoucherRequestResponse = z.infer<
  typeof organizationVoucherRequestResponseSchema
>;

export const organizationVoucherRequestListResponseSchema = z.object({
  requests: z.array(organizationVoucherRequestResponseSchema),
});
export type OrganizationVoucherRequestListResponse = z.infer<
  typeof organizationVoucherRequestListResponseSchema
>;
