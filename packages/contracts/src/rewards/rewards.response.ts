import { z } from 'zod';
import { voucherFieldsSchema } from './voucher-create.request';
import { voucherRequestResponseSchema } from './voucher-request.response';

/** SOON: before the first day. CLOSED: after the last day. GONE: none left. */
export const rewardStateSchema = z.enum(['OPEN', 'SOON', 'CLOSED', 'GONE']);
export type RewardState = z.infer<typeof rewardStateSchema>;

export const rewardVoucherSchema = voucherFieldsSchema
  .omit({ stock: true, isOffered: true })
  .extend({
    id: z.uuid(),
    remaining: z.number().int().min(0),
    /** Worked out with the member's own day. */
    state: rewardStateSchema,
  });
export type RewardVoucher = z.infer<typeof rewardVoucherSchema>;

export const companyRewardsSchema = z.object({
  organizationId: z.uuid(),
  organizationName: z.string(),
  /** Can be below zero, when a tick is removed after spending its points. */
  balance: z.number().int(),
  isOn: z.boolean(),
  vouchers: z.array(rewardVoucherSchema),
  requests: z.array(voucherRequestResponseSchema),
});
export type CompanyRewards = z.infer<typeof companyRewardsSchema>;

/** Points belong to one company, so every company has its own balance. */
export const rewardsResponseSchema = z.object({
  companies: z.array(companyRewardsSchema),
});
export type RewardsResponse = z.infer<typeof rewardsResponseSchema>;
