import type { UserProfile } from '@repo/db';
import {
  recommendationPromptContextSchema,
  type RecommendationPromptContext,
} from '@repo/contracts';

export const REFRESH_WINDOW_MS = 10 * 60 * 1000;
export const DISMISSED_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;

export function nextRefreshAt(now: Date): Date {
  return new Date(
    (Math.floor(now.getTime() / REFRESH_WINDOW_MS) + 1) * REFRESH_WINDOW_MS,
  );
}

export function recommendationRefreshKey(
  organizationId: string,
  userId: string,
  now: Date,
): string {
  return `recommendations-${organizationId}-${userId}-${Math.floor(now.getTime() / REFRESH_WINDOW_MS)}`;
}

export function normalizeRecommendationTitle(title: string): string {
  return title.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Only the bounded coaching fields leave the database, never the birth date or contact details. */
export function buildRecommendationContext(
  profile: UserProfile,
  activeHabitTitles: string[],
  dismissedTitles: string[],
  now: Date,
): RecommendationPromptContext {
  if (
    !profile.dateOfBirth ||
    !profile.jobTitle ||
    !profile.goals.length ||
    profile.stressLevel == null ||
    profile.sleepHours == null
  ) {
    throw new Error('Complete your profile before generating recommendations');
  }
  const birth = profile.dateOfBirth;
  const birthdayPending =
    now.getUTCMonth() < birth.getUTCMonth() ||
    (now.getUTCMonth() === birth.getUTCMonth() &&
      now.getUTCDate() < birth.getUTCDate());
  return recommendationPromptContextSchema.parse({
    profile: {
      age:
        now.getUTCFullYear() - birth.getUTCFullYear() - Number(birthdayPending),
      jobTitle: profile.jobTitle,
      goals: profile.goals,
      stressLevel: profile.stressLevel,
      sleepHours: Number(profile.sleepHours),
    },
    activeHabitTitles: activeHabitTitles
      .map((title) => title.slice(0, 120))
      .slice(0, 100),
    dismissedTitles: dismissedTitles
      .map((title) => title.slice(0, 120))
      .slice(0, 100),
  });
}
