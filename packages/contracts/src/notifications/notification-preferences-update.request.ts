import { z } from 'zod';
import { notificationPreferencesSchema } from './notification-preferences.schema';

/** Replaces every setting: send the whole object back. */
export const notificationPreferencesUpdateRequestSchema =
  notificationPreferencesSchema.refine(
    (body) => (body.quietFrom === null) === (body.quietUntil === null),
    {
      path: ['quietUntil'],
      message: 'Quiet hours need both a start and an end',
    },
  );
export type NotificationPreferencesUpdateRequest = z.infer<
  typeof notificationPreferencesUpdateRequestSchema
>;
