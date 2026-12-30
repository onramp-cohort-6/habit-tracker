import { z } from 'zod';
import { dateSchema } from '../common/date.schema';
import { notificationKindSchema } from './notification-kind.schema';

/** Also the data of each `notification` event on GET /notifications/stream. */
export const notificationResponseSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  kind: notificationKindSchema,
  title: z.string(),
  body: z.string(),
  /** Page in the web app, for example "/goals". */
  link: z.string(),
  /** Show it in the list, but play no sound and open no pop-up. */
  isSilent: z.boolean(),
  readAt: dateSchema.nullable(),
  createdAt: dateSchema,
});
export type NotificationResponse = z.infer<typeof notificationResponseSchema>;
