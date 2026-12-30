import { z } from 'zod';
import { notificationKindSchema } from '../notifications/notification-kind.schema';

/**
 * What the service worker receives. It can show on a locked screen, so it says
 * only what kind of news there is, never a name or a habit.
 */
export const pushMessageSchema = z.object({
  /** The notification's id. Use it as the `tag`, so one is shown once. */
  id: z.uuid(),
  kind: notificationKindSchema,
  title: z.string(),
  body: z.string(),
  /** Page to open after a click, for example "/goals". */
  link: z.string(),
});
export type PushMessage = z.infer<typeof pushMessageSchema>;
