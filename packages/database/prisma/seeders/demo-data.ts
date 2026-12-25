/**
 * Shared building blocks for the Faker demo data: habit ideas, goals and
 * habit schedules. Used by seedTechCorpProgram.ts (part of `npm run db:seed`)
 * and demo.ts (`npm run db:seed:demo`).
 */
import type { Faker } from '@faker-js/faker' with {
  'resolution-mode': 'import',
};
import type { FrequencyType, Prisma } from '../../src/generated/prisma/client';

export const DAY_MS = 86_400_000;

/** Faker is ESM-only and the seeders run as CommonJS, so load it dynamically. */
export async function loadFaker(): Promise<Faker> {
  return (await import('@faker-js/faker')).faker;
}

export const HABIT_IDEAS: Record<string, string[]> = {
  career: [
    'Plan tomorrow in 5 minutes',
    'Deep work block (90 min)',
    'Clear inbox to zero',
    'Write a daily standup note',
    'Learn one keyboard shortcut',
  ],
  health: [
    'Walk 8,000 steps',
    'Drink 2L of water',
    'Stretch for 10 minutes',
    'Lights out by 23:00',
    'Strength training session',
  ],
  social: [
    'Message a friend',
    'Lunch away from the desk with a colleague',
    'Call family',
    'Thank someone for their help',
  ],
  learning: [
    'Read 20 pages',
    'Practice a language for 15 minutes',
    'Watch one conference talk',
    'Write a short learning journal entry',
  ],
};

export const GOALS = [
  'Reduce burnout',
  'Get promoted',
  'Read more',
  'Improve sleep',
  'Exercise regularly',
  'Spend more time with family',
  'Learn a new skill',
  'Eat healthier',
];

export const TIMEZONES = [
  'UTC',
  'Asia/Beirut',
  'Europe/London',
  'America/New_York',
];

export type DemoFrequency =
  | { frequencyType: 'DAILY' | 'WEEKDAYS'; days: null; target: null }
  | { frequencyType: 'CUSTOM_DAYS'; days: number[]; target: null }
  | { frequencyType: 'X_PER_WEEK'; days: null; target: number };

export function randomFrequency(faker: Faker): DemoFrequency {
  const type = faker.helpers.weightedArrayElement<FrequencyType>([
    { weight: 4, value: 'DAILY' },
    { weight: 2, value: 'WEEKDAYS' },
    { weight: 2, value: 'CUSTOM_DAYS' },
    { weight: 2, value: 'X_PER_WEEK' },
  ]);
  if (type === 'CUSTOM_DAYS') {
    const days = faker.helpers
      .arrayElements([1, 2, 3, 4, 5, 6, 7], { min: 2, max: 4 })
      .sort((a, b) => a - b);
    return { frequencyType: type, days, target: null };
  }
  if (type === 'X_PER_WEEK') {
    return {
      frequencyType: type,
      days: null,
      target: faker.number.int({ min: 2, max: 5 }),
    };
  }
  return { frequencyType: type, days: null, target: null };
}

export function frequencyConfig(
  frequency: DemoFrequency,
): Prisma.InputJsonValue | undefined {
  if (frequency.frequencyType === 'CUSTOM_DAYS')
    return { days: frequency.days };
  if (frequency.frequencyType === 'X_PER_WEEK') {
    return { target: frequency.target };
  }
  return undefined;
}

/** ISO weekday 1 (Mon) .. 7 (Sun) of a UTC-midnight date. */
const isoWeekday = (date: Date) => ((date.getUTCDay() + 6) % 7) + 1;

export function isScheduled(frequency: DemoFrequency, date: Date): boolean {
  const weekday = isoWeekday(date);
  switch (frequency.frequencyType) {
    case 'DAILY':
      return true;
    case 'WEEKDAYS':
      return weekday <= 5;
    case 'CUSTOM_DAYS':
      return frequency.days.includes(weekday);
    case 'X_PER_WEEK':
      // Spread the weekly target over the week
      return weekday <= frequency.target + 1;
  }
}
