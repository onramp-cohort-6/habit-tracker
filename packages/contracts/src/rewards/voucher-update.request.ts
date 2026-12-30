import { z } from 'zod';
import {
  voucherCodesSchema,
  voucherFieldsSchema,
} from './voucher-create.request';

/** Send only what changes. `addCodes` adds to the codes already there. */
export const voucherUpdateRequestSchema = voucherFieldsSchema
  .partial()
  .extend({ addCodes: voucherCodesSchema.optional() });
export type VoucherUpdateRequest = z.infer<typeof voucherUpdateRequestSchema>;
