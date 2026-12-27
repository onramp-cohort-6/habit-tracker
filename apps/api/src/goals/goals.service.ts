import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, User } from '@repo/db';
import type {
  CoachGoalCreateRequest,
  GoalArchiveRequest,
  GoalCreateRequest,
  GoalListRequest,
  GoalListResponse,
  GoalMutationResponse,
  GoalResponse,
  GoalUpdateRequest,
  HabitCreateRequest,
  HabitResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';
import {
  HABIT_LIFE_AREA_SELECT,
  requireOrganizationId,
  toFrequencyConfigJson,
  toHabitResponse,
} from '../habits/habit-mapper';
import { computeTriggerHash } from '../profiles/trigger-hash';

const GOAL_INCLUDE = {
  coach: { select: { name: true } },
  habits: {
    include: { lifeArea: { select: HABIT_LIFE_AREA_SELECT } },
    orderBy: { createdAt: 'asc' as const },
  },
} as const;

type GoalWithRelations = Prisma.GoalGetPayload<{
  include: typeof GOAL_INCLUDE;
}>;

function toGoalResponse(row: GoalWithRelations): GoalResponse {
  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    coachId: row.coachId,
    coachName: row.coach?.name ?? null,
    title: row.title,
    description: row.description,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    habits: row.habits.map((h) => toHabitResponse(h)),
  };
}

@Injectable()
export class GoalsService {
  private readonly logger = new Logger(GoalsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: AiJobsService,
  ) {}

  async listForMember(
    caller: User,
    query: GoalListRequest,
  ): Promise<GoalListResponse> {
    const organizationId = requireOrganizationId(caller);
    const rows = await this.prisma.withTenantContext(caller, (tx) =>
      tx.goal.findMany({
        where: {
          organizationId,
          userId: caller.id,
          isArchived: query.archived,
          ...(query.coachId ? { coachId: query.coachId } : {}),
        },
        include: GOAL_INCLUDE,
        orderBy: { createdAt: 'desc' },
      }),
    );
    return { goals: rows.map(toGoalResponse) };
  }

  async createForMember(
    caller: User,
    input: GoalCreateRequest,
  ): Promise<GoalMutationResponse> {
    const organizationId = requireOrganizationId(caller);
    const result = await this.prisma.withTenantContext(caller, async (tx) => {
      const goal = await tx.goal.create({
        data: {
          organizationId,
          userId: caller.id,
          coachId: null,
          title: input.title,
          description: input.description ?? null,
        },
        include: GOAL_INCLUDE,
      });
      const refresh = await this.syncProfileGoalsAndReserve(
        tx,
        organizationId,
        caller.id,
      );
      return { goal: toGoalResponse(goal), refresh };
    });

    const refreshQueued = await this.enqueueIfNeeded(
      organizationId,
      caller.id,
      result.refresh,
    );
    this.logger.log(
      `Created personal goal ${result.goal.id} for user ${caller.id}`,
    );
    return { goal: result.goal, refreshQueued };
  }

  async updateForMember(
    caller: User,
    goalId: string,
    input: GoalUpdateRequest,
  ): Promise<GoalMutationResponse> {
    const organizationId = requireOrganizationId(caller);
    const result = await this.prisma.withTenantContext(caller, async (tx) => {
      const existing = await tx.goal.findFirst({
        where: { id: goalId, organizationId, userId: caller.id },
        select: { id: true, coachId: true },
      });
      if (!existing) {
        throw new NotFoundException('Goal not found');
      }
      if (existing.coachId !== null) {
        throw new ForbiddenException(
          'Only the assigning coach can edit this goal',
        );
      }
      const goal = await tx.goal.update({
        where: { id: goalId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
        },
        include: GOAL_INCLUDE,
      });
      const refresh = await this.syncProfileGoalsAndReserve(
        tx,
        organizationId,
        caller.id,
      );
      return { goal: toGoalResponse(goal), refresh };
    });

    const refreshQueued = await this.enqueueIfNeeded(
      organizationId,
      caller.id,
      result.refresh,
    );
    return { goal: result.goal, refreshQueued };
  }

  async setArchivedForMember(
    caller: User,
    goalId: string,
    input: GoalArchiveRequest,
  ): Promise<GoalMutationResponse> {
    const organizationId = requireOrganizationId(caller);
    const result = await this.prisma.withTenantContext(caller, async (tx) => {
      const existing = await tx.goal.findFirst({
        where: { id: goalId, organizationId, userId: caller.id },
        select: { id: true, coachId: true },
      });
      if (!existing) {
        throw new NotFoundException('Goal not found');
      }
      if (existing.coachId !== null) {
        throw new ForbiddenException(
          'Only the assigning coach can archive this goal',
        );
      }
      const goal = await tx.goal.update({
        where: { id: goalId },
        data: { isArchived: input.isArchived },
        include: GOAL_INCLUDE,
      });
      const refresh = await this.syncProfileGoalsAndReserve(
        tx,
        organizationId,
        caller.id,
      );
      return { goal: toGoalResponse(goal), refresh };
    });

    const refreshQueued = await this.enqueueIfNeeded(
      organizationId,
      caller.id,
      result.refresh,
    );
    return { goal: result.goal, refreshQueued };
  }

  // ─── Coach endpoints (strictly scoped to active CoachMemberAssignment) ─────

  async listForCoach(
    coach: User,
    memberId: string,
    query: GoalListRequest,
  ): Promise<GoalListResponse> {
    const organizationId = requireOrganizationId(coach);
    const rows = await this.prisma.withTenantContext(coach, async (tx) => {
      await this.assertAssigned(tx, organizationId, coach.id, memberId);
      // RLS further limits visibility to this coach's assigned goals, plus personal goals
      // only if the member granted FULL_HABITS consent to this coach.
      return tx.goal.findMany({
        where: {
          organizationId,
          userId: memberId,
          isArchived: query.archived,
        },
        include: GOAL_INCLUDE,
        orderBy: { createdAt: 'desc' },
      });
    });
    return { goals: rows.map(toGoalResponse) };
  }

  async createForCoach(
    coach: User,
    memberId: string,
    input: CoachGoalCreateRequest,
  ): Promise<GoalMutationResponse> {
    const organizationId = requireOrganizationId(coach);
    const result = await this.prisma.withTenantContext(coach, async (tx) => {
      await this.assertAssigned(tx, organizationId, coach.id, memberId);

      const habitsToCreate = input.habits ?? [];
      if (habitsToCreate.length > 0) {
        const areaIds = [...new Set(habitsToCreate.map((h) => h.lifeAreaId))];
        const sharedAreas = await tx.lifeArea.findMany({
          where: {
            organizationId,
            id: { in: areaIds },
            userId: null,
            isArchived: false,
          },
          select: { id: true },
        });
        if (sharedAreas.length !== areaIds.length) {
          throw new BadRequestException(
            'Coach-assigned habits must use active shared organization life areas',
          );
        }
      }

      const goal = await tx.goal.create({
        data: {
          organizationId,
          userId: memberId,
          coachId: coach.id,
          title: input.title,
          description: input.description ?? null,
        },
      });

      for (const h of habitsToCreate) {
        await tx.habit.create({
          data: {
            organizationId,
            userId: memberId,
            lifeAreaId: h.lifeAreaId,
            goalId: goal.id,
            coachId: coach.id,
            title: h.title,
            notes: h.notes ?? null,
            frequencyType: h.frequencyType,
            frequencyConfig: toFrequencyConfigJson(h),
          },
        });
      }

      const full = await tx.goal.findFirstOrThrow({
        where: { id: goal.id, organizationId, userId: memberId },
        include: GOAL_INCLUDE,
      });
      return toGoalResponse(full);
    });

    this.logger.log(
      `Coach ${coach.id} created goal ${result.id} with ${result.habits.length} habit(s) for member ${memberId}`,
    );
    return { goal: result, refreshQueued: false };
  }

  async updateForCoach(
    coach: User,
    memberId: string,
    goalId: string,
    input: GoalUpdateRequest,
  ): Promise<GoalMutationResponse> {
    const organizationId = requireOrganizationId(coach);
    const goal = await this.prisma.withTenantContext(coach, async (tx) => {
      await this.assertAssigned(tx, organizationId, coach.id, memberId);
      const existing = await tx.goal.findFirst({
        where: {
          id: goalId,
          organizationId,
          userId: memberId,
          coachId: coach.id,
        },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException('Goal not found');
      }
      return tx.goal.update({
        where: { id: goalId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
        },
        include: GOAL_INCLUDE,
      });
    });
    return { goal: toGoalResponse(goal), refreshQueued: false };
  }

  async setArchivedForCoach(
    coach: User,
    memberId: string,
    goalId: string,
    input: GoalArchiveRequest,
  ): Promise<GoalMutationResponse> {
    const organizationId = requireOrganizationId(coach);
    const goal = await this.prisma.withTenantContext(coach, async (tx) => {
      await this.assertAssigned(tx, organizationId, coach.id, memberId);
      const existing = await tx.goal.findFirst({
        where: {
          id: goalId,
          organizationId,
          userId: memberId,
          coachId: coach.id,
        },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException('Goal not found');
      }
      return tx.goal.update({
        where: { id: goalId },
        data: { isArchived: input.isArchived },
        include: GOAL_INCLUDE,
      });
    });
    return { goal: toGoalResponse(goal), refreshQueued: false };
  }

  async addHabitForCoach(
    coach: User,
    memberId: string,
    goalId: string,
    input: HabitCreateRequest,
  ): Promise<HabitResponse> {
    const organizationId = requireOrganizationId(coach);
    const created = await this.prisma.withTenantContext(coach, async (tx) => {
      await this.assertAssigned(tx, organizationId, coach.id, memberId);
      const goal = await tx.goal.findFirst({
        where: {
          id: goalId,
          organizationId,
          userId: memberId,
          coachId: coach.id,
          isArchived: false,
        },
        select: { id: true },
      });
      if (!goal) {
        throw new NotFoundException('Goal not found');
      }
      const area = await tx.lifeArea.findFirst({
        where: {
          id: input.lifeAreaId,
          organizationId,
          userId: null,
          isArchived: false,
        },
        select: { id: true },
      });
      if (!area) {
        throw new BadRequestException(
          'Coach-assigned habits must use an active shared organization life area',
        );
      }
      return tx.habit.create({
        data: {
          organizationId,
          userId: memberId,
          lifeAreaId: input.lifeAreaId,
          goalId: goal.id,
          coachId: coach.id,
          title: input.title,
          notes: input.notes ?? null,
          frequencyType: input.frequencyType,
          frequencyConfig: toFrequencyConfigJson(input),
        },
        include: { lifeArea: { select: HABIT_LIFE_AREA_SELECT } },
      });
    });
    return toHabitResponse(created, 0);
  }

  private async assertAssigned(
    tx: Prisma.TransactionClient,
    organizationId: string,
    coachId: string,
    memberId: string,
  ): Promise<void> {
    const assignment = await tx.coachMemberAssignment.findFirst({
      where: { organizationId, coachId, memberId, unassignedAt: null },
      select: { id: true },
    });
    if (!assignment) {
      throw new ForbiddenException('This member is not assigned to you');
    }
  }

  private async syncProfileGoalsAndReserve(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
  ): Promise<{
    idempotencyKey: string;
    payload: { triggerHash: string };
  } | null> {
    const scope = { organizationId, userId };
    await tx.organizationMembership.updateMany({
      where: { userId, organizationId, status: 'ACTIVE' },
      data: { updatedAt: new Date() },
    });

    const activeGoals = await tx.goal.findMany({
      where: { organizationId, userId, isArchived: false },
      select: { title: true },
      orderBy: { createdAt: 'asc' },
    });
    const goalTitles = activeGoals.map((g) => g.title);

    const previous = await tx.userProfile.findFirst({ where: scope });
    const triggerHash = computeTriggerHash({
      jobTitle: previous?.jobTitle ?? null,
      goals: goalTitles,
      stressLevel: previous?.stressLevel ?? null,
    });
    const previousHash =
      previous?.triggerHash ??
      computeTriggerHash({
        jobTitle: previous?.jobTitle ?? null,
        goals: previous?.goals ?? [],
        stressLevel: previous?.stressLevel ?? null,
      });

    await tx.userProfile.upsert({
      where: { userId_organizationId: scope },
      create: { ...scope, goals: goalTitles, triggerHash },
      update: { goals: goalTitles, triggerHash },
    });

    if (triggerHash === previousHash) {
      return null;
    }

    const idempotencyKey = `rec-${organizationId}-${userId}-${triggerHash}`;
    const payload = { triggerHash };
    await this.jobs.reserve(
      'RECOMMENDATIONS',
      organizationId,
      userId,
      payload,
      idempotencyKey,
      tx,
    );
    return { idempotencyKey, payload };
  }

  private async enqueueIfNeeded(
    organizationId: string,
    userId: string,
    refresh: {
      idempotencyKey: string;
      payload: { triggerHash: string };
    } | null,
  ): Promise<boolean> {
    if (!refresh) return false;
    try {
      const job = await this.jobs.enqueue(
        'RECOMMENDATIONS',
        organizationId,
        userId,
        refresh.payload,
        refresh.idempotencyKey,
      );
      return job.status === 'QUEUED' || job.status === 'PROCESSING';
    } catch {
      this.logger.warn(
        `Could not enqueue recommendations refresh after goal change for user ${userId}`,
      );
      return false;
    }
  }
}
