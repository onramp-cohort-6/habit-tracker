import type {
  IsoDateString,
  LifeAreaCompletion,
  MostImprovedArea,
  OrganizationDashboardResponse,
  OrganizationLifeAreaTrend,
  OrganizationTrendPoint,
  ScoreBucket,
  ScoreDistributionEntry,
  SharedMemberSummary,
} from '@repo/contracts';
import type {
  AnalyticsCheckIn,
  AnalyticsHabit,
  AnalyticsLifeArea,
} from './analytics.types';
import { heatmap30 } from './heatmap';
import { addDays } from './schedule';
import { overallScore, weeklyAreaCompletion } from './score-calculator';

/** k-anonymity: breakdowns need at least this many active participants. */
export const MINIMUM_PARTICIPANTS = 5;
export const SUPPRESSION_REASON =
  'Insufficient participants for anonymised breakdown';

const TREND_DAYS = 30;
const SCORE_BUCKETS: readonly ScoreBucket[] = [
  '0-25',
  '26-50',
  '51-75',
  '76-100',
];

export interface OrganizationMemberData {
  readonly userId: string;
  readonly name: string | null;
  readonly habits: readonly AnalyticsHabit[];
  readonly checkIns: readonly AnalyticsCheckIn[];
}

export interface OrganizationAggregatorInput {
  /** The reference day, in the caller's timezone. */
  readonly today: IsoDateString;
  /** The organisation's shared life areas (members' private areas excluded). */
  readonly lifeAreas: readonly AnalyticsLifeArea[];
  /** Every MEMBER of the organisation. */
  readonly members: readonly OrganizationMemberData[];
  /** Members with an active SUMMARY_ONLY consent, by user id → grantedAt. */
  readonly consents: ReadonlyMap<string, Date>;
}

type MemberStats = {
  readonly member: OrganizationMemberData;
  readonly thisWeek: LifeAreaCompletion[];
  readonly lastWeek: LifeAreaCompletion[];
  readonly score: number;
};

/**
 * Builds the coach/admin organisation dashboard from per-member analytics,
 * reusing the member scoring functions so both dashboards agree. Nothing here
 * names a member except the opt-in `sharedWithYou` list.
 */
export function aggregateOrganizationDashboard(
  input: OrganizationAggregatorInput,
): OrganizationDashboardResponse {
  const { today, lifeAreas, members, consents } = input;

  const participants = members.filter((m) =>
    hasCheckInBetween(m, addDays(today, -6), today),
  );
  const previousParticipants = members.filter((m) =>
    hasCheckInBetween(m, addDays(today, -13), addDays(today, -7)),
  );
  const participationRate = percent(participants.length, members.length);
  const previousParticipationRate = percent(
    previousParticipants.length,
    members.length,
  );

  const statsFor = (member: OrganizationMemberData): MemberStats => ({
    member,
    thisWeek: weeklyAreaCompletion(
      lifeAreas,
      member.habits,
      member.checkIns,
      today,
    ),
    lastWeek: weeklyAreaCompletion(
      lifeAreas,
      member.habits,
      member.checkIns,
      addDays(today, -7),
    ),
    score: overallScore(lifeAreas, member.habits, member.checkIns, today),
  });

  const suppressed = participants.length < MINIMUM_PARTICIPANTS;
  const participantStats = suppressed ? [] : participants.map(statsFor);
  const areaTrends = suppressed
    ? null
    : lifeAreaTrends(lifeAreas, participantStats);

  return {
    asOfDate: today,
    totalMembers: members.length,
    activeMembers: participants.length,
    participationRate,
    previousParticipationRate,
    participationDelta: participationRate - previousParticipationRate,
    minimumParticipants: MINIMUM_PARTICIPANTS,
    suppressed,
    suppressionReason: suppressed ? SUPPRESSION_REASON : null,
    averageScore: suppressed
      ? null
      : Math.round(mean(participantStats.map((s) => s.score))),
    mostImprovedArea: areaTrends ? mostImproved(areaTrends) : null,
    lifeAreas: areaTrends,
    trend: suppressed ? null : trendline(participants, today),
    scoreDistribution: suppressed
      ? null
      : scoreDistribution(participantStats.map((s) => s.score)),
    sharedWithYou: sharedSummaries(members, consents, statsFor),
  };
}

function hasCheckInBetween(
  member: OrganizationMemberData,
  from: IsoDateString,
  to: IsoDateString,
): boolean {
  return member.checkIns.some(
    (c) => c.checkInDate >= from && c.checkInDate <= to,
  );
}

/**
 * Average of members' completion per area. Each member counts once, and only
 * for areas where they have an active habit, so one busy member cannot
 * dominate an area.
 */
function lifeAreaTrends(
  lifeAreas: readonly AnalyticsLifeArea[],
  stats: readonly MemberStats[],
): OrganizationLifeAreaTrend[] {
  return [...lifeAreas]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((area) => {
      const averageFor = (week: 'thisWeek' | 'lastWeek') =>
        Math.round(
          mean(
            stats
              .map((s) => s[week].find((c) => c.lifeAreaId === area.id))
              .filter(
                (c): c is LifeAreaCompletion =>
                  c !== undefined && c.activeHabitCount > 0,
              )
              .map((c) => c.completionPercent),
          ),
        );
      return {
        lifeAreaId: area.id,
        key: area.key,
        name: area.name,
        colorHex: area.colorHex,
        sortOrder: area.sortOrder,
        thisWeekPercent: averageFor('thisWeek'),
        lastWeekPercent: averageFor('lastWeek'),
      };
    });
}

function mostImproved(
  areas: readonly OrganizationLifeAreaTrend[],
): MostImprovedArea | null {
  let best: MostImprovedArea | null = null;
  for (const area of areas) {
    const deltaPercent = area.thisWeekPercent - area.lastWeekPercent;
    if (deltaPercent > 0 && (!best || deltaPercent > best.deltaPercent)) {
      best = {
        lifeAreaId: area.lifeAreaId,
        key: area.key,
        name: area.name,
        colorHex: area.colorHex,
        deltaPercent,
      };
    }
  }
  return best;
}

/** Pooled completed / scheduled occurrences per day across participants. */
function trendline(
  participants: readonly OrganizationMemberData[],
  today: IsoDateString,
): OrganizationTrendPoint[] {
  const totals = new Map<
    IsoDateString,
    { completed: number; scheduled: number }
  >();
  for (const member of participants) {
    for (const cell of heatmap30(
      member.habits,
      member.checkIns,
      today,
      TREND_DAYS,
    )) {
      const day = totals.get(cell.date) ?? { completed: 0, scheduled: 0 };
      day.completed += cell.completedCount;
      day.scheduled += cell.scheduledCount;
      totals.set(cell.date, day);
    }
  }

  const points: OrganizationTrendPoint[] = [];
  for (let offset = TREND_DAYS - 1; offset >= 0; offset--) {
    const date = addDays(today, -offset);
    const day = totals.get(date) ?? { completed: 0, scheduled: 0 };
    points.push({
      date,
      completedCount: day.completed,
      scheduledCount: day.scheduled,
      completionPercent: percent(day.completed, day.scheduled),
    });
  }
  return points;
}

function scoreDistribution(
  scores: readonly number[],
): ScoreDistributionEntry[] {
  const counts = new Map<ScoreBucket, number>(SCORE_BUCKETS.map((b) => [b, 0]));
  for (const score of scores) {
    const bucket = bucketFor(score);
    counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
  }
  return SCORE_BUCKETS.map((bucket) => ({
    bucket,
    memberCount: counts.get(bucket) ?? 0,
  }));
}

function bucketFor(score: number): ScoreBucket {
  if (score <= 25) return '0-25';
  if (score <= 50) return '26-50';
  if (score <= 75) return '51-75';
  return '76-100';
}

/** Only members who opted in, whatever the participant count. */
function sharedSummaries(
  members: readonly OrganizationMemberData[],
  consents: ReadonlyMap<string, Date>,
  statsFor: (member: OrganizationMemberData) => MemberStats,
): SharedMemberSummary[] {
  return members
    .filter((m) => consents.has(m.userId))
    .map((member) => {
      const stats = statsFor(member);
      return {
        userId: member.userId,
        name: member.name,
        sharedSince: consents.get(member.userId)!,
        overallScore: stats.score,
        lifeAreas: stats.thisWeek
          .filter((c) => c.activeHabitCount > 0)
          .map((c) => ({
            lifeAreaId: c.lifeAreaId,
            name: c.name,
            colorHex: c.colorHex,
            completionPercent: c.completionPercent,
          })),
      };
    })
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
}

function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / whole) * 100)));
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}
