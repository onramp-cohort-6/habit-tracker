import { z } from 'zod';
import { notificationPreferencesSchema } from './notification-preferences.schema';

export const notificationPreferencesResponseSchema =
  notificationPreferencesSchema;
export type NotificationPreferencesResponse = z.infer<
  typeof notificationPreferencesResponseSchema
>;
