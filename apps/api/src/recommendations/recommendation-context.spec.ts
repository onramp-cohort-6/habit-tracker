import { Prisma, type UserProfile } from '@repo/db';
import {
  buildRecommendationContext,
  nextRefreshAt,
  recommendationRefreshKey,
} from './recommendation-context';

const profile = {
  dateOfBirth: new Date('1996-06-15'),
  jobTitle: 'Designer',
  goals: ['Read more'],
  stressLevel: 4,
  sleepHours: new Prisma.Decimal('6.25'),
} as UserProfile;

describe('recommendation context', () => {
  it('derives age in UTC at the birthday boundary', () => {
    expect(
      buildRecommendationContext(
        profile,
        [],
        [],
        new Date('2026-06-14T23:59:59Z'),
      ).profile.age,
    ).toBe(29);
    expect(
      buildRecommendationContext(
        profile,
        [],
        [],
        new Date('2026-06-15T00:00:00Z'),
      ).profile.age,
    ).toBe(30);
  });
  it('bounds habit context while preserving fractional sleep', () => {
    const result = buildRecommendationContext(
      profile,
      Array(110).fill('x'.repeat(200)) as string[],
      [],
      new Date('2026-12-25'),
    );
    expect(result.profile.sleepHours).toBe(6.25);
    expect(result.activeHabitTitles).toHaveLength(100);
    expect(result.activeHabitTitles[0]).toHaveLength(120);
  });
  it('requires the actual profile fields instead of inventing personal data', () => {
    expect(() =>
      buildRecommendationContext(
        { ...profile, dateOfBirth: null },
        [],
        [],
        new Date(),
      ),
    ).toThrow('Complete your profile');
  });
  it('uses tenant/user-specific ten-minute buckets and exposes the next boundary', () => {
    const before = new Date('2026-12-25T12:09:59Z');
    const after = new Date('2026-12-25T12:10:00Z');
    expect(recommendationRefreshKey('org', 'user', before)).not.toBe(
      recommendationRefreshKey('org', 'user', after),
    );
    expect(recommendationRefreshKey('other', 'user', before)).not.toBe(
      recommendationRefreshKey('org', 'user', before),
    );
    expect(nextRefreshAt(before)).toEqual(after);
  });
});
