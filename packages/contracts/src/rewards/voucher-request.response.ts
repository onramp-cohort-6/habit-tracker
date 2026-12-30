import { z } from 'zod';
import { isoDateStringSchema } from '../common/iso-date-string.schema';
import { voucherRequestStatusSchema } from './voucher-request-status.schema';

/** The member's own request, and the voucher once it is approved. */
export const voucherRequestResponseSchema = z.object({
  id: z.uuid(),
  voucherId: z.uuid(),
  title: z.string(),
  points: z.number().int(),
  status: voucherRequestStatusSchema,
  code: z.string().nullable(),
  /** Last day the voucher can be used. */
  expiresOn: isoDateStringSchema.nullable(),
  requestedAt: z.coerce.date(),
});
export type VoucherRequestResponse = z.infer<
  typeof voucherRequestResponseSchema
>;
