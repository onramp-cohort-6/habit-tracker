import { z } from 'zod';

export const voucherRequestStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'DECLINED',
]);
export type VoucherRequestStatus = z.infer<typeof voucherRequestStatusSchema>;
