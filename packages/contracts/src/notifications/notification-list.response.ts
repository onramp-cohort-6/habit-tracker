import { z } from 'zod';
import { notificationResponseSchema } from './notification.response';

export const notificationListResponseSchema = z.object({
  notifications: z.array(notificationResponseSchema),
  /** null on the last page. */
  nextCursor: z.string().nullable(),
});
export type NotificationListResponse = z.infer<
  typeof notificationListResponseSchema
>;
