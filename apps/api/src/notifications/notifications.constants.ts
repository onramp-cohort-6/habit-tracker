import type { NotificationKind, NotificationChannels } from '@repo/contracts';

export const NOTIFICATIONS_QUEUE = 'notifications';
export const NOTIFICATION_JOBS = { DELIVER: 'deliver' } as const;

/** Repeating work, on its own queue so tests can leave it switched off. */
export const NOTIFICATION_SCHEDULE_QUEUE = 'notification-schedule';
export const NOTIFICATION_SCHEDULES = {
  REMINDERS: { id: 'daily-reminders', pattern: '0 */15 * * * *' },
  CLEANUP: { id: 'notification-cleanup', pattern: '0 30 3 * * *' },
} as const;

export const NOTIFICATIONS_CHANNEL = 'notifications';
export const NOTIFICATION_KEEP_DAYS = 30;

/** What a person gets before they change anything. */
export const DEFAULT_CHANNELS: Readonly<
  Record<NotificationKind, NotificationChannels>
> = {
  COACH_UPDATE: { browser: true, email: true, phone: true },
  DAILY_REMINDER: { browser: true, email: false, phone: true },
  IDEAS_READY: { browser: true, email: false, phone: false },
  VOUCHER: { browser: true, email: true, phone: true },
  WEEKLY_INSIGHT: { browser: true, email: true, phone: false },
  EASIER_VERSION: { browser: true, email: false, phone: false },
  APPROVAL_WAITING: { browser: true, email: true, phone: true },
  MEMBER_JOINED: { browser: true, email: false, phone: false },
};
