import { Injectable, Logger } from '@nestjs/common';
import type { User } from '@repo/db';
import type { OrganizationDashboardResponse } from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import {
  fromDbDate,
  HABIT_LIFE_AREA_SELECT,
  requireOrganizationId,
  toAnalyticsHabit,
  toUtcMidnight,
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
    const organizationId = requireOrganizationId(caller);
    const today = localDateFor(this.now(), caller.timezone || 'UTC');

    const members = await this.prisma.user.findMany({
      where: { organizationId, role: 'MEMBER' },
      select: { id: true, name: true },
    });
    const memberIds = members.map((m) => m.id);

    const [lifeAreas, habitRows, checkInRows, consentRows] = await Promise.all([
      // Shared areas only: a member's private areas never reach coaches
      this.prisma.lifeArea.findMany({
        where: { organizationId, userId: null, isArchived: false },
        select: HABIT_LIFE_AREA_SELECT,
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.habit.findMany({
        where: { organizationId, userId: { in: memberIds } },
        select: {
          id: true,
          userId: true,
          lifeAreaId: true,
          isArchived: true,
          frequencyType: true,
          frequencyConfig: true,
        },
      }),
      this.prisma.habitCheckIn.findMany({
        where: {
          organizationId,
          userId: { in: memberIds },
          checkInDate: {
            gte: toUtcMidnight(addDays(today, -HISTORY_DAYS)),
            lte: toUtcMidnight(today),
          },
        },
        select: {
          userId: true,
          habitId: true,
          checkInDate: true,
          status: true,
        },
      }),
      this.prisma.sharingConsent.findMany({
        where: {
          organizationId,
          userId: { in: memberIds },
          scope: 'SUMMARY_ONLY',
          revokedAt: null,
        },
        select: { userId: true, grantedAt: true, createdAt: true },
      }),
    ]);

    const habitsByUser = groupBy(habitRows, (h) => h.userId);
    const checkInsByUser = groupBy(checkInRows, (c) => c.userId);

    const memberData: OrganizationMemberData[] = members.map((member) => ({
      userId: member.id,
      name: member.name,
      habits: (habitsByUser.get(member.id) ?? []).map((h): AnalyticsHabit =>
        toAnalyticsHabit(h),
      ),
      checkIns: (checkInsByUser.get(member.id) ?? []).map(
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
        consentRows.map((c) => [c.userId, c.grantedAt ?? c.createdAt]),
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
