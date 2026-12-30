import type { TimeOfDay } from '@repo/contracts';

const MINUTES_PER_DAY = 24 * 60;

/** Minutes since midnight on a clock in this time zone. */
export function localMinutes(instant: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const read = (type: 'hour' | 'minute') =>
    Number(parts.find((part) => part.type === type)?.value);
  return read('hour') * 60 + read('minute');
}

function toMinutes(time: TimeOfDay): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours! * 60 + minutes!;
}

/** Minutes from the last time the clock showed `time` until now. */
export function minutesSince(time: TimeOfDay, nowMinutes: number): number {
  return (nowMinutes - toMinutes(time) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/** Quiet hours can pass midnight. The end itself is not quiet any more. */
export function isQuietTime(
  nowMinutes: number,
  from: TimeOfDay | null,
  until: TimeOfDay | null,
): boolean {
  if (from === null || until === null) return false;
  const length = minutesSince(from, toMinutes(until));
  return minutesSince(from, nowMinutes) < length;
}
