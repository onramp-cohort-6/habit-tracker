import type { Frequency, FrequencyType, IsoDateString } from '@repo/contracts';

export const ISO_WEEKDAYS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 7, label: 'Sun' },
];

const WEEKDAY_LABEL_BY_NUMBER = new Map<number, string>(
  ISO_WEEKDAYS.map((item) => [item.value, item.label]),
);

export function formatFrequencyLabel(habit: Frequency): string {
  switch (habit.frequencyType) {
    case 'DAILY':
      return 'Daily';
    case 'WEEKDAYS':
      return 'Weekdays';
    case 'X_PER_WEEK':
      return `${habit.frequencyConfig.target}x / week`;
    case 'CUSTOM_DAYS': {
      const ordered = [...habit.frequencyConfig.days].sort((a, b) => a - b);
      const labels = ordered
        .map((day) => WEEKDAY_LABEL_BY_NUMBER.get(day))
        .filter((label): label is string => Boolean(label));
      return labels.length > 0 ? labels.join(', ') : 'Custom';
    }
  }
}

export function formatStreakLabel(
  streak: number,
  frequencyType: FrequencyType,
): string {
  const unit = frequencyType === 'X_PER_WEEK' ? 'w' : 'd';
  return `${streak}${unit}`;
}

export function getLocalTodayIso(timeZone?: string): IsoDateString {
  try {
    const zone = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fall back to UTC date below if timezone is invalid
  }
  return new Date().toISOString().slice(0, 10);
}

export function shiftIsoDate(
  isoDate: IsoDateString,
  deltaDays: number,
): IsoDateString {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export function formatLongDate(isoDate: IsoDateString): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatShortDate(isoDate: IsoDateString): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatShortTodayLabel(
  isoDate: IsoDateString,
  todayIso: IsoDateString,
): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (isoDate === todayIso) {
    const monthDay = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    return `Today, ${monthDay}`;
  }
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
