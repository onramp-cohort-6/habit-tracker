import { z } from 'zod';
import { notificationKindSchema } from './notification-kind.schema';

export const notificationChannelsSchema = z.object({
  browser: z.boolean(),
  email: z.boolean(),
  phone: z.boolean(),
});
export type NotificationChannels = z.infer<typeof notificationChannelsSchema>;

export const notificationToneSchema = z.enum(['CHIME', 'DROP', 'BELL']);
export type NotificationTone = z.infer<typeof notificationToneSchema>;

export const bellStyleSchema = z.enum(['NUMBER', 'DOT', 'NONE']);
export type BellStyle = z.infer<typeof bellStyleSchema>;

/** A time of day in the person's own time zone, for example "21:00". */
export const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 21:00');
export type TimeOfDay = z.infer<typeof timeOfDaySchema>;

export const notificationPreferencesSchema = z.object({
  channels: z.record(notificationKindSchema, notificationChannelsSchema),
  soundOn: z.boolean(),
  tone: notificationToneSchema,
  bellStyle: bellStyleSchema,
  /** Both null: no quiet hours. */
  quietFrom: timeOfDaySchema.nullable(),
  quietUntil: timeOfDaySchema.nullable(),
  /** null: no daily reminder. */
  reminderAt: timeOfDaySchema.nullable(),
});
