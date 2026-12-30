import { z } from 'zod';

export const notificationUnreadCountResponseSchema = z.object({
  unreadCount: z.number().int().nonnegative(),
});
export type NotificationUnreadCountResponse = z.infer<
  typeof notificationUnreadCountResponseSchema
>;
