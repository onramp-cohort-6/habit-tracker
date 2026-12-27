import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import type { Habit, HabitCheckIn, SharingScope, User } from '@repo/db';
import type {
  CoachMemberDetailResponse,
  CoachMemberListResponse,
  CoachMemberPersonalSummary,
  CoachNeedsAttentionResponse,
  CoachRosterMemberResponse,
  GoalResponse,
  IsoDateString,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import {
  addDays,
  calculateStreak,
  isScheduledOn,
  localDateFor,
} from '../dashboard';
import { aggregateOrganizationDashboard } from '../dashboard/organization-aggregator';
import type { AnalyticsCheckIn } from '../dashboard/analytics.types';
import {
  HABIT_INCLUDE,
  HABIT_LIFE_AREA_SELECT,
  fromDbDate,
  requireOrganizationId,
  toAnalyticsHabit,
  toHabitResponse,
} from '../habits/habit-mapper';
import { computeGoalProgress } from '../goals/goal-progress';
import { toAdjustmentResponse } from '../habit-adjustments/habit-adjustments.service';

interface DashboardHabitRow {
  id: string;
  userId: string;
  lifeAreaId: string;
  isArchived: boolean;
  frequencyType: Habit['frequencyType'];
  frequencyConfig: Habit['frequencyConfig'];
}

interface DashboardCheckInRow {
  userId: string;
  habitId: string;
  checkInDate: Date;
  status: HabitCheckIn['status'];
}

function evaluateAssignedAdherence(
  assignedHabits: readonly Pick<
    Habit,
    | 'id'
    | 'lifeAreaId'
    | 'isArchived'
    | 'frequencyType'
    | 'frequencyConfig'
    | 'createdAt'
  >[],
  checkIns: readonly AnalyticsCheckIn[],
  today: IsoDateString,
): {
  completionRate7d: number | null;
  missedDays7d: number;
  needsAttention: boolean;
  attentionReason: string | null;
} {
  if (assignedHabits.length === 0) {
    return {
      completionRate7d: null,
      missedDays7d: 0,
      needsAttention: false,
      attentionReason: null,
    };
  }

  const completedKeys = new Set(
    checkIns
      .filter((c) => c.status === 'COMPLETED')
      .map((c) => `${c.habitId}:${c.checkInDate}`),
  );

  let scheduled7d = 0;
  let completed7d = 0;
  let maxMissedStreak = 0;

  for (const habit of assignedHabits) {
    const analyticsHabit = toAnalyticsHabit(habit);
    const createdIso = habit.createdAt.toISOString().slice(0, 10);
    let currentMissStreak = 0;

    for (let offset = 6; offset >= 0; offset--) {
      const date = addDays(today, -offset);
      if (date < createdIso && !completedKeys.has(`${habit.id}:${date}`)) {
        continue;
      }
      if (!isScheduledOn(analyticsHabit, date)) {
        continue;
      }
      scheduled7d++;
      if (completedKeys.has(`${habit.id}:${date}`)) {
        completed7d++;
        currentMissStreak = 0;
      } else {
        currentMissStreak++;
        if (currentMissStreak > maxMissedStreak) {
          maxMissedStreak = currentMissStreak;
        }
      }
    }
  }

  const missedDays7d = Math.max(0, scheduled7d - completed7d);
  if (scheduled7d === 0) {
    return {
      completionRate7d: null,
      missedDays7d: 0,
      needsAttention: false,
      attentionReason: null,
    };
  }

  const completionRate7d = Math.min(
    100,
    Math.round((completed7d / scheduled7d) * 100),
  );
  if (completionRate7d < 40) {
    return {
      completionRate7d,
      missedDays7d,
      needsAttention: true,
      attentionReason: `${completionRate7d}% adherence over the last 7 days`,
    };
  }
  if (maxMissedStreak >= 2) {
    return {
      completionRate7d,
      missedDays7d,
      needsAttention: true,
      attentionReason: `Missed ${maxMissedStreak} consecutive scheduled days`,
    };
  }

  return {
    completionRate7d,
    missedDays7d,
    needsAttention: false,
    attentionReason: null,
  };
}

@Injectable()
export class CoachToolsService {
  private readonly logger = new Logger(CoachToolsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async listMembers(coach: User): Promise<CoachMemberListResponse> {
    const organizationId = requireOrganizationId(coach);
    const today = localDateFor(new Date(), coach.timezone || 'UTC');
    const from7d = new Date(`${addDays(today, -6)}T00:00:00.000Z`);
    const toDate = new Date(`${today}T00:00:00.000Z`);

    const members = await this.prisma.withTenantContext(coach, async (tx) => {
      const assignments = await tx.coachMemberAssignment.findMany({
        where: { organizationId, coachId: coach.id, unassignedAt: null },
        include: { member: { select: { id: true, name: true } } },
        orderBy: { assignedAt: 'asc' },
      });
      if (assignments.length === 0) {
        return [] as CoachRosterMemberResponse[];
      }

      const memberIds = assignments.map((a) => a.memberId);
      const [consents, goals, assignedHabits, checkIns, pendingAdjustments] =
        await Promise.all([
          tx.sharingConsent.findMany({
            where: {
              organizationId,
              coachId: coach.id,
              userId: { in: memberIds },
              revokedAt: null,
            },
            orderBy: { createdAt: 'desc' },
            select: { userId: true, scope: true },
          }),
          tx.goal.findMany({
            where: {
              organizationId,
              coachId: coach.id,
              userId: { in: memberIds },
              isArchived: false,
            },
            select: { userId: true },
          }),
          tx.habit.findMany({
            where: {
              organizationId,
              coachId: coach.id,
              userId: { in: memberIds },
              isArchived: false,
            },
            select: {
              id: true,
              userId: true,
              lifeAreaId: true,
              isArchived: true,
              frequencyType: true,
              frequencyConfig: true,
              createdAt: true,
            },
          }),
          tx.habitCheckIn.findMany({
            where: {
              organizationId,
              userId: { in: memberIds },
              checkInDate: { gte: from7d, lte: toDate },
              status: 'COMPLETED',
              habit: { coachId: coach.id, isArchived: false },
            },
            select: {
              userId: true,
              habitId: true,
              checkInDate: true,
              status: true,
            },
          }),
          tx.aiHabitAdjustment.findMany({
            where: {
              organizationId,
              coachId: coach.id,
              userId: { in: memberIds },
              requiresCoachApproval: true,
              status: 'PENDING',
              habit: { isArchived: false },
            },
            select: { userId: true },
          }),
        ]);

      const consentByMember = new Map<string, SharingScope>();
      for (const c of consents) {
        if (!consentByMember.has(c.userId)) {
          consentByMember.set(c.userId, c.scope);
        }
      }

      const goalsCountByMember = new Map<string, number>();
      for (const g of goals) {
        goalsCountByMember.set(
          g.userId,
          (goalsCountByMember.get(g.userId) ?? 0) + 1,
        );
      }

      const adjCountByMember = new Map<string, number>();
      for (const adj of pendingAdjustments) {
        adjCountByMember.set(
          adj.userId,
          (adjCountByMember.get(adj.userId) ?? 0) + 1,
        );
      }

      return assignments.map((a): CoachRosterMemberResponse => {
        const memberHabits = assignedHabits.filter(
          (h) => h.userId === a.memberId,
        );
        const memberCheckIns: AnalyticsCheckIn[] = checkIns
          .filter((c) => c.userId === a.memberId)
          .map((c) => ({
            habitId: c.habitId,
            checkInDate: fromDbDate(c.checkInDate),
            status: c.status,
          }));
        const adherence = evaluateAssignedAdherence(
          memberHabits,
          memberCheckIns,
          today,
        );
        return {
          memberId: a.memberId,
          name: a.member.name,
          assignedAt: a.assignedAt,
          sharingScope: consentByMember.get(a.memberId) ?? 'NONE',
          assignedGoalsCount: goalsCountByMember.get(a.memberId) ?? 0,
          assignedHabitsCount: memberHabits.length,
          assignedCompletionRate7d: adherence.completionRate7d,
          missedDays7d: adherence.missedDays7d,
          needsAttention: adherence.needsAttention,
          attentionReason: adherence.attentionReason,
          pendingAdjustmentsCount: adjCountByMember.get(a.memberId) ?? 0,
        };
      });
    });

    const needsAttention = members.filter(
      (m) => m.needsAttention || m.pendingAdjustmentsCount > 0,
    );
    return { members, needsAttention };
  }

  async getNeedsAttention(coach: User): Promise<CoachNeedsAttentionResponse> {
    const { needsAttention } = await this.listMembers(coach);
    const pendingAdjustmentsCount = needsAttention.reduce(
      (sum, m) => sum + m.pendingAdjustmentsCount,
      0,
    );
    return { members: needsAttention, pendingAdjustmentsCount };
  }

  async getMemberDetail(
    coach: User,
    memberId: string,
  ): Promise<CoachMemberDetailResponse> {
    const organizationId = requireOrganizationId(coach);
    const today = localDateFor(new Date(), coach.timezone || 'UTC');
    const from30d = new Date(`${addDays(today, -30)}T00:00:00.000Z`);
    const toDate = new Date(`${today}T00:00:00.000Z`);

    return this.prisma.withTenantContext(coach, async (tx) => {
      const assignment = await tx.coachMemberAssignment.findFirst({
        where: {
          organizationId,
          coachId: coach.id,
          memberId,
          unassignedAt: null,
        },
        include: { member: { select: { id: true, name: true } } },
      });
      if (!assignment) {
        throw new ForbiddenException('This member is not assigned to you');
      }

      const [consent, sharedLifeAreas, assignedGoalRows, adjustmentRows] =
        await Promise.all([
          tx.sharingConsent.findFirst({
            where: {
              organizationId,
              coachId: coach.id,
              userId: memberId,
              revokedAt: null,
            },
            orderBy: { createdAt: 'desc' },
            select: { scope: true },
          }),
          tx.lifeArea.findMany({
            where: { organizationId, userId: null, isArchived: false },
            orderBy: { sortOrder: 'asc' },
          }),
          tx.goal.findMany({
            where: {
              organizationId,
              userId: memberId,
              coachId: coach.id,
              isArchived: false,
            },
            include: {
              organization: { select: { name: true, type: true } },
              coach: { select: { name: true } },
              habits: {
                include: HABIT_INCLUDE,
                orderBy: { createdAt: 'asc' },
              },
            },
            orderBy: { createdAt: 'desc' },
          }),
          tx.aiHabitAdjustment.findMany({
            where: {
              organizationId,
              coachId: coach.id,
              userId: memberId,
              requiresCoachApproval: true,
              status: 'PENDING',
              habit: { isArchived: false },
            },
            include: {
              user: { select: { name: true } },
              habit: {
                select: {
                  id: true,
                  title: true,
                  lifeAreaId: true,
                  goalId: true,
                  coachId: true,
                  notes: true,
                  isArchived: true,
                  lifeArea: { select: HABIT_LIFE_AREA_SELECT },
                },
              },
            },
            orderBy: { createdAt: 'desc' },
          }),
        ]);

      const sharingScope: SharingScope = consent?.scope ?? 'NONE';
      const assignedHabitIds = assignedGoalRows.flatMap((g) =>
        g.habits.map((h) => h.id),
      );
      const assignedCheckIns =
        assignedHabitIds.length > 0
          ? await tx.habitCheckIn.findMany({
              where: {
                organizationId,
                userId: memberId,
                habitId: { in: assignedHabitIds },
                status: 'COMPLETED',
                checkInDate: { gte: from30d, lte: toDate },
              },
              select: { habitId: true, checkInDate: true, status: true },
            })
          : [];

      const checkInsByHabit = new Map<string, AnalyticsCheckIn[]>();
      for (const c of assignedCheckIns) {
        const entry: AnalyticsCheckIn = {
          habitId: c.habitId,
          checkInDate: fromDbDate(c.checkInDate),
          status: c.status,
        };
        const list = checkInsByHabit.get(c.habitId);
        if (list) list.push(entry);
        else checkInsByHabit.set(c.habitId, [entry]);
      }

      const assignedGoals: GoalResponse[] = assignedGoalRows.map((g) => {
        const streaks = new Map<string, number>();
        const rowCheckIns: AnalyticsCheckIn[] = [];
        for (const h of g.habits) {
          const hCheckIns = checkInsByHabit.get(h.id) ?? [];
          rowCheckIns.push(...hCheckIns);
          streaks.set(
            h.id,
            calculateStreak(toAnalyticsHabit(h), hCheckIns, today)
              .currentStreak,
          );
        }
        return {
          id: g.id,
          organizationId: g.organizationId,
          organizationName: g.organization.name,
          organizationType: g.organization.type,
          userId: g.userId,
          coachId: g.coachId,
          coachName: g.coach?.name ?? null,
          title: g.title,
          description: g.description,
          isArchived: g.isArchived,
          createdAt: g.createdAt,
          updatedAt: g.updatedAt,
          habits: g.habits.map((h) => toHabitResponse(h, streaks.get(h.id))),
          progress: computeGoalProgress(g.habits, rowCheckIns, today),
        };
      });

      let personalSummary: CoachMemberPersonalSummary | null = null;
      if (sharingScope === 'SUMMARY_ONLY' || sharingScope === 'FULL_HABITS') {
        const [habitRows, checkInRows] = await Promise.all([
          tx.$queryRaw<
            DashboardHabitRow[]
          >`SELECT * FROM organization_dashboard_habits()`,
          tx.$queryRaw<
            DashboardCheckInRow[]
          >`SELECT * FROM organization_dashboard_check_ins(${addDays(today, -44)}::date, ${today}::date)`,
        ]);
        const memberHabitRows = habitRows.filter((h) => h.userId === memberId);
        const memberCheckInRows = checkInRows.filter(
          (c) => c.userId === memberId,
        );
        const agg = aggregateOrganizationDashboard({
          today,
          lifeAreas: sharedLifeAreas,
          members: [
            {
              userId: memberId,
              name: assignment.member.name,
              habits: memberHabitRows.map(toAnalyticsHabit),
              checkIns: memberCheckInRows.map((c) => ({
                habitId: c.habitId,
                checkInDate: fromDbDate(c.checkInDate),
                status: c.status,
              })),
            },
          ],
          consents: new Map([[memberId, assignment.assignedAt]]),
        });
        const entry = agg.sharedWithYou.find((m) => m.userId === memberId);
        if (entry) {
          personalSummary = {
            overallScore: entry.overallScore,
            lifeAreas: entry.lifeAreas,
          };
        }
      }

      let personalGoals: GoalResponse[] = [];
      let personalHabits = [] as CoachMemberDetailResponse['personalHabits'];
      if (sharingScope === 'FULL_HABITS') {
        const [pGoals, pHabits] = await Promise.all([
          tx.goal.findMany({
            where: {
              organizationId,
              userId: memberId,
              coachId: null,
              isArchived: false,
            },
            include: {
              organization: { select: { name: true, type: true } },
              coach: { select: { name: true } },
              habits: {
                where: { coachId: null },
                include: HABIT_INCLUDE,
                orderBy: { createdAt: 'asc' },
              },
            },
            orderBy: { createdAt: 'desc' },
          }),
          tx.habit.findMany({
            where: {
              organizationId,
              userId: memberId,
              coachId: null,
              isArchived: false,
            },
            include: HABIT_INCLUDE,
            orderBy: { createdAt: 'desc' },
          }),
        ]);

        const pHabitIds = pHabits.map((h) => h.id);
        const pCheckIns =
          pHabitIds.length > 0
            ? await tx.habitCheckIn.findMany({
                where: {
                  organizationId,
                  userId: memberId,
                  habitId: { in: pHabitIds },
                  status: 'COMPLETED',
                  checkInDate: { gte: from30d, lte: toDate },
                },
                select: { habitId: true, checkInDate: true, status: true },
              })
            : [];
        const pCheckInsByHabit = new Map<string, AnalyticsCheckIn[]>();
        for (const c of pCheckIns) {
          const entry: AnalyticsCheckIn = {
            habitId: c.habitId,
            checkInDate: fromDbDate(c.checkInDate),
            status: c.status,
          };
          const list = pCheckInsByHabit.get(c.habitId);
          if (list) list.push(entry);
          else pCheckInsByHabit.set(c.habitId, [entry]);
        }

        personalGoals = pGoals.map((g) => {
          const rowCheckIns: AnalyticsCheckIn[] = [];
          for (const h of g.habits) {
            rowCheckIns.push(...(pCheckInsByHabit.get(h.id) ?? []));
          }
          return {
            id: g.id,
            organizationId: g.organizationId,
            organizationName: g.organization.name,
            organizationType: g.organization.type,
            userId: g.userId,
            coachId: null,
            coachName: null,
            title: g.title,
            description: g.description,
            isArchived: g.isArchived,
            createdAt: g.createdAt,
            updatedAt: g.updatedAt,
            habits: g.habits.map((h) =>
              toHabitResponse(
                h,
                calculateStreak(
                  toAnalyticsHabit(h),
                  pCheckInsByHabit.get(h.id) ?? [],
                  today,
                ).currentStreak,
              ),
            ),
            progress: computeGoalProgress(g.habits, rowCheckIns, today),
          };
        });

        personalHabits = pHabits.map((h) =>
          toHabitResponse(
            h,
            calculateStreak(
              toAnalyticsHabit(h),
              pCheckInsByHabit.get(h.id) ?? [],
              today,
            ).currentStreak,
          ),
        );
      }

      this.logger.debug(
        `Coach ${coach.id} loaded member ${memberId} (scope: ${sharingScope})`,
      );

      return {
        member: {
          id: assignment.member.id,
          name: assignment.member.name,
          assignedAt: assignment.assignedAt,
          sharingScope,
        },
        assignedGoals,
        personalSummary,
        personalGoals,
        personalHabits,
        pendingAdjustments: adjustmentRows.map(toAdjustmentResponse),
        sharedLifeAreas,
      };
    });
  }
}
