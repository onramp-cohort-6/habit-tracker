import { Injectable, Logger } from '@nestjs/common';
import type { Habit, HabitCheckIn, User } from '@repo/db';
import type { OrganizationDashboardResponse } from '@repo/contracts';
import {
  aggregateTenantContext,
  PrismaService,
  type AggregateTenantContext,
  type TenantContextUser,
} from '../database/prisma.service';
import {
  fromDbDate,
  HABIT_LIFE_AREA_SELECT,
  requireOrganizationId,
  toAnalyticsHabit,
} from '../habits/habit-mapper';
import type { AnalyticsCheckIn, AnalyticsHabit } from './analytics.types';
import {
  aggregateOrganizationDashboard,
  type OrganizationMemberData,
} from './organization-aggregator';
import { addDays, localDateFor } from './schedule';

/**
 * Check-in history to load: the 30-day trendline plus the previous week used
 * for participation and week-over-week deltas.
 */
const HISTORY_DAYS = 44;

// Rows of the organization_dashboard_* database functions (migration
// `life_area_invite_rls`). RLS hides members' habits from coaches, so these
// functions are the only way in, and they return no titles, notes or emails.
interface DashboardMemberRow {
  readonly userId: string;
  /** Null unless the member shares their summary. */
  readonly name: string | null;
  readonly sharedSince: Date | null;
}
type DashboardHabitRow = Pick<
  Habit,
  | 'id'
  | 'userId'
  | 'lifeAreaId'
  | 'isArchived'
  | 'frequencyType'
  | 'frequencyConfig'
>;
type DashboardCheckInRow = Pick<
  HabitCheckIn,
  'userId' | 'habitId' | 'checkInDate' | 'status'
>;

@Injectable()
export class OrganizationDashboardService {
  private readonly logger = new Logger(OrganizationDashboardService.name);

  constructor(private readonly prisma: PrismaService) {}

  protected now(): Date {
    return new Date();
  }

  async getOrganizationDashboard(
    caller: User,
  ): Promise<OrganizationDashboardResponse> {
    return this.computeDashboard(
      caller,
      requireOrganizationId(caller),
      caller.timezone || 'UTC',
    );
  }

  /**
   * The same dashboard for a scheduled job, which has no signed-in coach.
   * Dated in UTC, like the schedule.
   */
  async getScheduledOrganizationDashboard(
    organizationId: string,
  ): Promise<OrganizationDashboardResponse> {
    return this.computeDashboard(
      aggregateTenantContext(organizationId),
      organizationId,
      'UTC',
    );
  }

  private async computeDashboard(
    tenant: TenantContextUser | AggregateTenantContext,
    organizationId: string,
    timezone: string,
  ): Promise<OrganizationDashboardResponse> {
    const today = localDateFor(this.now(), timezone);

    const { lifeAreas, members, habitRows, checkInRows } =
      await this.prisma.withTenantContext(tenant, async (tx) => ({
        // Shared areas only: a member's private areas never reach coaches
        lifeAreas: await tx.lifeArea.findMany({
          where: { organizationId, userId: null, isArchived: false },
          select: HABIT_LIFE_AREA_SELECT,
          orderBy: { sortOrder: 'asc' },
        }),
        members: await tx.$queryRaw<DashboardMemberRow[]>`
          SELECT * FROM organization_dashboard_members()`,
        habitRows: await tx.$queryRaw<DashboardHabitRow[]>`
          SELECT * FROM organization_dashboard_habits()`,
        checkInRows: await tx.$queryRaw<DashboardCheckInRow[]>`
          SELECT * FROM organization_dashboard_check_ins(
            ${addDays(today, -HISTORY_DAYS)}::date, ${today}::date)`,
      }));

    const habitsByUser = groupBy(habitRows, (h) => h.userId);
    const checkInsByUser = groupBy(checkInRows, (c) => c.userId);

    const memberData: OrganizationMemberData[] = members.map((member) => ({
      userId: member.userId,
      name: member.name,
      habits: (habitsByUser.get(member.userId) ?? []).map((h): AnalyticsHabit =>
        toAnalyticsHabit(h),
      ),
      checkIns: (checkInsByUser.get(member.userId) ?? []).map(
        (c): AnalyticsCheckIn => ({
          habitId: c.habitId,
          checkInDate: fromDbDate(c.checkInDate),
          status: c.status,
        }),
      ),
    }));

    const response = aggregateOrganizationDashboard({
      today,
      lifeAreas,
      members: memberData,
      consents: new Map(
        members.flatMap((m) =>
          m.sharedSince ? [[m.userId, m.sharedSince] as const] : [],
        ),
      ),
    });

    this.logger.debug(
      `Computed organization dashboard for ${organizationId} (suppressed: ${response.suppressed})`,
    );
    return response;
  }
}

function groupBy<T>(
  rows: readonly T[],
  keyOf: (row: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) {
      group.push(row);
    } else {
      groups.set(key, [row]);
    }
  }
  return groups;
}
