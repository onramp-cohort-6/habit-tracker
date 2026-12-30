import type { Notification, NotificationPreference } from '@repo/db';
import {
  notificationChannelsSchema,
  notificationKindSchema,
  type NotificationChannels,
  type NotificationKind,
  type NotificationPreferencesResponse,
  type NotificationResponse,
} from '@repo/contracts';
import { DEFAULT_CHANNELS } from './notifications.constants';

export function toNotificationResponse(
  row: Notification,
): NotificationResponse {
  return {
    id: row.id,
    organizationId: row.organizationId,
    kind: row.kind,
    title: row.title,
    body: row.body,
    link: row.link,
    isSilent: row.isSilent,
    readAt: row.readAt,
    createdAt: row.createdAt,
  };
}

/** The saved settings, or the defaults. A kind added later gets its default. */
export function toPreferencesResponse(
  row: NotificationPreference | null,
): NotificationPreferencesResponse {
  const saved = (row?.channels ?? {}) as Record<string, unknown>;
  const channels = Object.fromEntries(
    notificationKindSchema.options.map((kind) => {
      const parsed = notificationChannelsSchema.safeParse(saved[kind]);
      return [
        kind,
        parsed.success ? parsed.data : { ...DEFAULT_CHANNELS[kind] },
      ];
    }),
  ) as Record<NotificationKind, NotificationChannels>;

  return {
    channels,
    soundOn: row?.soundOn ?? true,
    tone: row?.tone ?? 'CHIME',
    bellStyle: row?.bellStyle ?? 'NUMBER',
    quietFrom: row?.quietFrom ?? null,
    quietUntil: row?.quietUntil ?? null,
    reminderAt: row?.reminderAt ?? null,
  };
}
