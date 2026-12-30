import { z } from 'zod';
import { isoDateStringSchema } from '../common/iso-date-string.schema';
import { voucherIconSchema } from './voucher-icon.schema';

export const voucherCodesSchema = z
  .array(z.string().trim().min(1).max(100))
  .max(1000)
  .refine((codes) => new Set(codes).size === codes.length, {
    message: 'Codes must be different from each other',
  });

export const voucherFieldsSchema = z.object({
  title: z.string().trim().min(1, 'Name is required').max(100),
  description: z.string().trim().max(500),
  icon: voucherIconSchema,
  points: z.number().int().min(1).max(100_000),
  /** How many there are in total, given ones included. */
  stock: z.number().int().min(1).max(10_000),
  opensOn: isoDateStringSchema,
  /** Last day members can ask. Null means no last day. */
  closesOn: isoDateStringSchema.nullable(),
  /** How many days the voucher can be used after approval. */
  validDays: z.number().int().min(1).max(730),
  isOffered: z.boolean(),
});

export const voucherCreateRequestSchema = voucherFieldsSchema
  .extend({
    description: voucherFieldsSchema.shape.description.default(''),
    closesOn: voucherFieldsSchema.shape.closesOn.default(null),
    isOffered: voucherFieldsSchema.shape.isOffered.default(true),
    /** The company's own codes. Leave it out and we make a code each time. */
    codes: voucherCodesSchema.default([]),
  })
  .refine(({ opensOn, closesOn }) => closesOn === null || closesOn >= opensOn, {
    message: 'The last day cannot be before the first day',
    path: ['closesOn'],
  });
export type VoucherCreateRequest = z.infer<typeof voucherCreateRequestSchema>;
/** What a form holds before the defaults are filled in. */
export type VoucherCreateInput = z.input<typeof voucherCreateRequestSchema>;
