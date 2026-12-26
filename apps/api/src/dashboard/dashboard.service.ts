import { Injectable, Logger } from '@nestjs/common';
import type { User } from '@repo/db';
import type { IsoDateString, MemberDashboardResponse } from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import {
  fromDbDate,
  HABIT_LIFE_AREA_SELECT,
  requireOrganizationId,
  toAnalyticsHabit,
  toUtcMidnight,
} from '../habits/habit-mapper';
import type { AnalyticsCheckIn } from './analytics.types';
import { heatmap30 } from './heatmap';
import { isScheduledOn, localDateFor } from './schedule';
import { overallScore, weeklyAreaCompletion } from './score-calculator';
import { calculateOverallStreak } from './streak-calculator';

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(private readonly prisma: PrismaService) {}

  protected now(): Date {
    return new Date();
  }

  /** Shared, PII-free inputs for J2 analytics and weekly coaching. */
  async getMemberAnalytics(user: User, asOfDate?: IsoDateString) {
    const organizationId = requireOrganizationId(user);
    const today = asOfDate ?? localDateFor(this.now(), user.timezone || 'UTC');

    const { lifeAreaRows, habitRows, checkInRows } =
      await this.prisma.withTenantContext(user, async (tx) => {
        const lifeAreaRows = await tx.lifeArea.findMany({
          where: {
            organizationId,
            OR: [
              { userId: null, isArchived: false },
              { userId: user.id, isArchived: false },
              // An archived area still counts while it has active habits
              { userId: user.id, habits: { some: { isArchived: false } } },
            ],
          },
          select: HABIT_LIFE_AREA_SELECT,
          orderBy: { sortOrder: 'asc' },
        });
        const habitRows = await tx.habit.findMany({
          where: {
            organizationId,
            userId: user.id,
          },
          select: {
            id: true,
            lifeAreaId: true,
            isArchived: true,
            frequencyType: true,
            frequencyConfig: true,
          },
        });
        const checkInRows = await tx.habitCheckIn.findMany({
          where: {
            organizationId,
            userId: user.id,
            checkInDate: { lte: toUtcMidnight(today) },
          },
          select: {
            habitId: true,
            checkInDate: true,
            status: true,
          },
        });
        return { lifeAreaRows, habitRows, checkInRows };
      });

    const analyticsHabits = habitRows.map(toAnalyticsHabit);
    const analyticsCheckIns: AnalyticsCheckIn[] = checkInRows.map((c) => ({
      habitId: c.habitId,
      checkInDate: fromDbDate(c.checkInDate),
      status: c.status,
    }));

    return { today, lifeAreaRows, analyticsHabits, analyticsCheckIns };
  }

  async getMemberDashboard(user: User): Promise<MemberDashboardResponse> {
    const { today, lifeAreaRows, analyticsHabits, analyticsCheckIns } =
      await this.getMemberAnalytics(user);

    const activeHabits = analyticsHabits.filter((h) => !h.isArchived);
    const scheduledTodayIds = new Set(
      activeHabits
        .filter((habit) => isScheduledOn(habit, today))
        .map((habit) => habit.id),
    );
    const completedTodayIds = new Set(
      analyticsCheckIns
        .filter(
          (c) =>
            c.checkInDate === today &&
            c.status === 'COMPLETED' &&
            scheduledTodayIds.has(c.habitId),
        )
        .map((c) => c.habitId),
    );

    const streak = calculateOverallStreak(
      analyticsHabits,
      analyticsCheckIns,
      today,
    );
    const lifeAreaCompletions = weeklyAreaCompletion(
      lifeAreaRows,
      analyticsHabits,
      analyticsCheckIns,
      today,
    );
    const score = overallScore(
      lifeAreaRows,
      analyticsHabits,
      analyticsCheckIns,
      today,
    );
    const heatmap = heatmap30(analyticsHabits, analyticsCheckIns, today, 30);

    this.logger.debug(`Computed member dashboard for user ${user.id}`);

    return {
      asOfDate: today,
      overallScore: score,
      currentStreak: streak.currentStreak,
      bestStreak: streak.bestStreak,
      todayProgress: {
        completed: completedTodayIds.size,
        scheduled: scheduledTodayIds.size,
      },
      totalActiveHabits: activeHabits.length,
      lifeAreaCompletions,
      heatmap,
    };
  }
}
