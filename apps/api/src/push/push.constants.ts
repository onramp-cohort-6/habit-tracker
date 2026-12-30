import type { NotificationKind } from '@repo/contracts';

export const PUSH_QUEUE = 'push';
export const PUSH_JOBS = { SEND: 'send' } as const;

/** The oldest devices are forgotten above this number. */
export const MAX_DEVICES = 10;
export const PUSH_TIMEOUT_MS = 10_000;
/** How long the push service waits for a phone that is off. */
export const PUSH_KEEP_SECONDS = 12 * 60 * 60;

/** Shown on a locked screen: no names, no habits, no numbers. */
export const PUSH_TEXTS: Readonly<Record<NotificationKind, string>> = {
  COACH_UPDATE: 'You have news from your coach',
  DAILY_REMINDER: 'Your daily reminder',
  IDEAS_READY: 'New ideas are ready for you',
  VOUCHER: 'You have news about a reward',
  WEEKLY_INSIGHT: 'Your weekly insight is ready',
  EASIER_VERSION: 'There is a new suggestion for you',
  APPROVAL_WAITING: 'Something is waiting for your approval',
  MEMBER_JOINED: 'Someone new joined',
};

/**
 * Push services of the browsers. The address comes from the browser and the
 * API calls it, so any other address could reach into our own network.
 */
const PUSH_HOSTS: readonly RegExp[] = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, // Firefox
  /^([a-z0-9-]+\.)+notify\.windows\.com$/, // Edge
  /^([a-z0-9-]+\.)*push\.apple\.com$/, // Safari
];

export function isPushService(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    PUSH_HOSTS.some((host) => host.test(url.hostname))
  );
}
