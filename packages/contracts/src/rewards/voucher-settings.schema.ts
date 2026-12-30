import { z } from 'zod';

/** Both the request and the response of `PUT /organization/voucher-settings`. */
export const voucherSettingsSchema = z.object({ isOn: z.boolean() });
export type VoucherSettings = z.infer<typeof voucherSettingsSchema>;
