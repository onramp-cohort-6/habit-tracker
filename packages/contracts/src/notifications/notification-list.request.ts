import { z } from 'zod';
import { notificationKindSchema } from './notification-kind.schema';

export const NOTIFICATION_PAGE_SIZE = 20;

/** `kind` can be repeated: `?kind=COACH_UPDATE&kind=VOUCHER`. */
export const notificationListRequestSchema = z.object({
  kind: z
    .union([
      z.array(notificationKindSchema),
      notificationKindSchema.transform((kind) => [kind]),
    ])
    .optional(),
  unread: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  /** `nextCursor` of the page before. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(NOTIFICATION_PAGE_SIZE),
});
export type NotificationListRequest = z.infer<
  typeof notificationListRequestSchema
>;
