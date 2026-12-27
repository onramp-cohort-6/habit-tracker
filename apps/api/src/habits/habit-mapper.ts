import { BadRequestException } from '@nestjs/common';
import { Prisma, type FrequencyType, type Habit, type User } from '@repo/db';
import {
  customDaysConfigSchema,
  xPerWeekConfigSchema,
  type Frequency,
  type HabitFrequency,
  type HabitResponse,
  type IsoDateString,
} from '@repo/contracts';
import type { AnalyticsHabit } from '../dashboard/analytics.types';

export const HABIT_LIFE_AREA_SELECT = {
  id: true,
  key: true,
  name: true,
  colorHex: true,
  sortOrder: true,
} as const;

export type HabitWithLifeArea = Habit & {
  lifeArea: {
    id: string;
    key: string | null;
    name: string;
    colorHex: string;
    sortOrder: number;
  };
  goal?: { title: string } | null;
  coach?: { name: string } | null;
  organization?: { name: string; type: 'PERSONAL' | 'ORGANIZATION' } | null;
};

export const HABIT_INCLUDE = {
  lifeArea: { select: HABIT_LIFE_AREA_SELECT },
  goal: { select: { title: true } },
  coach: { select: { name: true } },
  organization: { select: { name: true, type: true } },
} as const;

export function requireOrganizationId(user: User): string {
  if (!user.organizationId) {
    throw new BadRequestException('User must belong to an organization');
  }
  return user.organizationId;
}

export function toUtcMidnight(isoDate: IsoDateString): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function fromDbDate(date: Date): IsoDateString {
  return date.toISOString().slice(0, 10);
}

export function toFrequency(
  frequencyType: FrequencyType,
  frequencyConfig: Prisma.JsonValue,
): Frequency {
  switch (frequencyType) {
    case 'DAILY':
      return { frequencyType: 'DAILY' };
    case 'WEEKDAYS':
      return { frequencyType: 'WEEKDAYS' };
    case 'CUSTOM_DAYS': {
      const parsed = customDaysConfigSchema.safeParse(frequencyConfig);
      if (parsed.success) {
        return {
          frequencyType: 'CUSTOM_DAYS',
          frequencyConfig: parsed.data,
        };
      }
      return {
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [1, 2, 3, 4, 5] },
      };
    }
    case 'X_PER_WEEK': {
      const parsed = xPerWeekConfigSchema.safeParse(frequencyConfig);
      if (parsed.success) {
        return {
          frequencyType: 'X_PER_WEEK',
          frequencyConfig: parsed.data,
        };
      }
      const raw =
        frequencyConfig &&
        typeof frequencyConfig === 'object' &&
        !Array.isArray(frequencyConfig)
          ? (frequencyConfig as Record<string, unknown>).timesPerWeek
          : undefined;
      const fallbackParsed = xPerWeekConfigSchema.safeParse({ target: raw });
      return {
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: fallbackParsed.success
          ? fallbackParsed.data
          : { target: 3 },
      };
    }
  }
}

export function toHabitFrequency(
  frequencyType: FrequencyType,
  frequencyConfig: Prisma.JsonValue,
): HabitFrequency {
  const freq = toFrequency(frequencyType, frequencyConfig);
  switch (freq.frequencyType) {
    case 'DAILY':
      return { frequencyType: 'DAILY', frequencyConfig: {} };
    case 'WEEKDAYS':
      return { frequencyType: 'WEEKDAYS', frequencyConfig: {} };
    case 'CUSTOM_DAYS':
      return {
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [...freq.frequencyConfig.days] },
      };
    case 'X_PER_WEEK':
      return {
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: freq.frequencyConfig.target },
      };
  }
}

export function normalizeHabitFrequency(freq: HabitFrequency): Frequency {
  switch (freq.frequencyType) {
    case 'DAILY':
      return { frequencyType: 'DAILY' };
    case 'WEEKDAYS':
      return { frequencyType: 'WEEKDAYS' };
    case 'CUSTOM_DAYS':
      return {
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: {
          days: [...new Set(freq.frequencyConfig.days)].sort((a, b) => a - b),
        },
      };
    case 'X_PER_WEEK':
      return {
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: freq.frequencyConfig.target },
      };
  }
}

export function toFrequencyConfigJson(
  input: Frequency,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
  switch (input.frequencyType) {
    case 'DAILY':
    case 'WEEKDAYS':
      return Prisma.DbNull;
    case 'CUSTOM_DAYS':
      return { days: [...input.frequencyConfig.days] };
    case 'X_PER_WEEK':
      return { target: input.frequencyConfig.target };
  }
}

export function toAnalyticsHabit(
  row: Pick<
    Habit,
    'id' | 'lifeAreaId' | 'isArchived' | 'frequencyType' | 'frequencyConfig'
  >,
): AnalyticsHabit {
  const frequency = toFrequency(row.frequencyType, row.frequencyConfig);
  return {
    id: row.id,
    lifeAreaId: row.lifeAreaId,
    isArchived: row.isArchived,
    ...frequency,
  };
}

export function toHabitResponse(
  row: HabitWithLifeArea,
  currentStreak?: number,
): HabitResponse {
  const frequency = toFrequency(row.frequencyType, row.frequencyConfig);
  const base = {
    id: row.id,
    organizationId: row.organizationId,
    ...(row.organization
      ? {
          organizationName: row.organization.name,
          organizationType: row.organization.type,
        }
      : {}),
    userId: row.userId,
    lifeAreaId: row.lifeAreaId,
    goalId: row.goalId,
    ...(row.goal !== undefined ? { goalTitle: row.goal?.title ?? null } : {}),
    coachId: row.coachId,
    ...(row.coach !== undefined ? { coachName: row.coach?.name ?? null } : {}),
    title: row.title,
    notes: row.notes,
    isArchived: row.isArchived,
    parentHabitId: row.parentHabitId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lifeArea: { ...row.lifeArea },
    ...frequency,
  };

  if (currentStreak !== undefined) {
    return { ...base, currentStreak };
  }
  return base;
}
