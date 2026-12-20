import type {
  CheckInStatus,
  Frequency,
  IsoDateString,
  LifeAreaCompletion,
} from '@repo/contracts';

export type AnalyticsHabit = Frequency & {
  readonly id: string;
  readonly lifeAreaId: string;
  readonly isArchived: boolean;
  readonly createdAtDate?: IsoDateString;
  readonly archivedAtDate?: IsoDateString;
};

export interface AnalyticsCheckIn {
  readonly habitId: string;
  readonly checkInDate: IsoDateString;
  readonly status: CheckInStatus;
}

export interface AnalyticsLifeArea {
  readonly id: string;
  readonly key: string | null;
  readonly name: string;
  readonly colorHex: string;
  readonly sortOrder: number;
}

export interface StreakResult {
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly unit: 'days' | 'weeks';
}

export interface OverallStreakResult {
  readonly currentStreak: number;
  readonly bestStreak: number;
}

export type WeeklyAreaCompletionResult = LifeAreaCompletion;
