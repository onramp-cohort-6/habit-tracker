import type { CheckInStatus, IsoDateString } from '@repo/contracts';
import type { AnalyticsLifeArea } from './analytics.types';
import {
  aggregateOrganizationDashboard,
  MINIMUM_PARTICIPANTS,
  SUPPRESSION_REASON,
  type OrganizationMemberData,
} from './organization-aggregator';
import { addDays } from './schedule';

const TODAY: IsoDateString = '2026-12-20';

const CAREER: AnalyticsLifeArea = {
  id: '11111111-1111-4111-8111-111111111111',
  key: 'career',
  name: 'Career',
  colorHex: '#3B82F6',
  sortOrder: 0,
};
const HEALTH: AnalyticsLifeArea = {
  id: '22222222-2222-4222-8222-222222222222',
  key: 'health',
  name: 'Health',
  colorHex: '#10B981',
  sortOrder: 1,
};
const LIFE_AREAS = [CAREER, HEALTH];

/**
 * A member with one DAILY habit in `area`, checked in on each `daysAgo`
 * offset (0 = today) with `status`.
 */
function member(
  index: number,
  daysAgo: readonly number[],
  {
    area = CAREER,
    status = 'COMPLETED',
  }: { area?: AnalyticsLifeArea; status?: CheckInStatus } = {},
): OrganizationMemberData {
  const userId = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
  const habitId = `habit-${index}`;
  return {
    userId,
    name: `Member ${index}`,
    habits: [
      {
        id: habitId,
        lifeAreaId: area.id,
        isArchived: false,
        frequencyType: 'DAILY',
      },
    ],
    checkIns: daysAgo.map((offset) => ({
      habitId,
      checkInDate: addDays(TODAY, -offset),
      status,
    })),
  };
}

function aggregate(
  members: OrganizationMemberData[],
  consents: Map<string, Date> = new Map(),
) {
  return aggregateOrganizationDashboard({
    today: TODAY,
    lifeAreas: LIFE_AREAS,
    members,
    consents,
  });
}

const activeMembers = (count: number, from = 1) =>
  Array.from({ length: count }, (_, i) => member(from + i, [0, 1, 2]));

describe('aggregateOrganizationDashboard', () => {
  it('requires 5 participants', () => {
    expect(MINIMUM_PARTICIPANTS).toBe(5);
  });

  it('suppresses every breakdown with 4 active participants (k = 4)', () => {
    const inactive = [member(90, [20]), member(91, [])];
    const result = aggregate([...activeMembers(4), ...inactive]);

    expect(result).toMatchObject({
      totalMembers: 6,
      activeMembers: 4,
      participationRate: 67,
      suppressed: true,
      suppressionReason: SUPPRESSION_REASON,
      averageScore: null,
      mostImprovedArea: null,
      lifeAreas: null,
      trend: null,
      scoreDistribution: null,
    });
  });

  it('returns the full breakdown with 5 active participants (k = 5)', () => {
    const result = aggregate([...activeMembers(5), member(90, [])]);

    expect(result.suppressed).toBe(false);
    expect(result.suppressionReason).toBeNull();
    expect(result.activeMembers).toBe(5);
    expect(result.averageScore).toEqual(expect.any(Number));
    expect(result.lifeAreas?.map((a) => a.name)).toEqual(['Career', 'Health']);
    expect(result.trend).toHaveLength(30);
    expect(result.trend?.at(-1)?.date).toBe(TODAY);
    const distributed = result.scoreDistribution?.reduce(
      (sum, b) => sum + b.memberCount,
      0,
    );
    expect(distributed).toBe(5);
  });

  it('counts a skipped check-in as participation, scored in the lowest bucket', () => {
    const skipper = member(6, [0], { status: 'SKIPPED' });
    const result = aggregate([...activeMembers(4), skipper]);

    expect(result.activeMembers).toBe(5);
    expect(
      result.scoreDistribution?.find((b) => b.bucket === '0-25')?.memberCount,
    ).toBeGreaterThanOrEqual(1);
  });

  it('puts a member who completed every day of the week in the top bucket', () => {
    const perfect = member(6, [0, 1, 2, 3, 4, 5, 6]);
    const result = aggregate([...activeMembers(4), perfect]);

    expect(
      result.scoreDistribution?.find((b) => b.bucket === '76-100')?.memberCount,
    ).toBeGreaterThanOrEqual(1);
  });

  it('reports participation against the previous week', () => {
    const members = [
      member(1, [0, 8]),
      member(2, [0, 9]),
      member(3, [0]),
      member(4, [0]),
      member(5, [0]),
    ];
    const result = aggregate(members);

    expect(result.participationRate).toBe(100);
    expect(result.previousParticipationRate).toBe(40);
    expect(result.participationDelta).toBe(60);
  });

  it('averages each area over members with a habit there, and finds the most improved area', () => {
    const careerSteady = (i: number) =>
      member(i, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    const healthNewThisWeek = (i: number) =>
      member(i, [0, 1, 2, 3, 4, 5, 6], { area: HEALTH });
    const result = aggregate([
      careerSteady(1),
      careerSteady(2),
      careerSteady(3),
      healthNewThisWeek(4),
      healthNewThisWeek(5),
    ]);

    const career = result.lifeAreas?.find((a) => a.name === 'Career');
    const health = result.lifeAreas?.find((a) => a.name === 'Health');
    expect(career).toMatchObject({
      thisWeekPercent: 100,
      lastWeekPercent: 100,
    });
    expect(health).toMatchObject({ thisWeekPercent: 100, lastWeekPercent: 0 });
    expect(result.mostImprovedArea).toMatchObject({
      name: 'Health',
      deltaPercent: 100,
    });
  });

  it('has no most improved area when nothing went up', () => {
    // Same three check-ins in each of the last two weeks
    const steady = Array.from({ length: 5 }, (_, i) =>
      member(i + 1, [0, 1, 2, 7, 8, 9]),
    );
    const result = aggregate(steady);

    expect(result.lifeAreas?.[0]).toMatchObject({
      thisWeekPercent: 43,
      lastWeekPercent: 43,
    });
    expect(result.mostImprovedArea).toBeNull();
  });

  it('never names a member who has not opted in', () => {
    const members = activeMembers(6);
    const result = aggregate(members);
    const json = JSON.stringify(result);

    expect(result.sharedWithYou).toEqual([]);
    for (const m of members) {
      expect(json).not.toContain(m.userId);
      expect(json).not.toContain(String(m.name));
      for (const habit of m.habits) {
        expect(json).not.toContain(habit.id);
      }
    }
  });

  it('lists only consenting members in sharedWithYou, even when suppressed', () => {
    const first = member(1, [0]);
    const sharer = member(2, [0, 1]);
    const third = member(3, [0]);
    const grantedAt = new Date('2026-12-10T09:00:00Z');
    const result = aggregate(
      [first, sharer, third],
      new Map([[sharer.userId, grantedAt]]),
    );

    expect(result.suppressed).toBe(true);
    expect(result.sharedWithYou).toHaveLength(1);
    expect(result.sharedWithYou[0]).toMatchObject({
      userId: sharer.userId,
      name: 'Member 2',
      sharedSince: grantedAt,
      overallScore: 29,
      lifeAreas: [{ name: 'Career', completionPercent: 29 }],
    });
    const json = JSON.stringify(result);
    expect(json).not.toContain(first.userId);
    expect(json).not.toContain(third.userId);
  });

  it('handles an organisation with no members', () => {
    expect(aggregate([])).toMatchObject({
      totalMembers: 0,
      activeMembers: 0,
      participationRate: 0,
      suppressed: true,
      sharedWithYou: [],
    });
  });
});
