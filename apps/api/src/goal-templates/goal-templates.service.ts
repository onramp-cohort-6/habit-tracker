import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, User } from '@repo/db';
import type {
  GoalArchiveRequest,
  GoalResponse,
  GoalTemplateAssignRequest,
  GoalTemplateAssignResponse,
  GoalTemplateCreateRequest,
  GoalTemplateHabitInput,
  GoalTemplateListResponse,
  GoalTemplateResponse,
  GoalTemplateUpdateRequest,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { coachGoalNews } from '../goals/coach-goal-news';
import { NotifierService } from '../notifications/notifier.service';
import {
  HABIT_INCLUDE,
  HABIT_LIFE_AREA_SELECT,
  requireOrganizationId,
  toFrequency,
  toFrequencyConfigJson,
  toHabitResponse,
} from '../habits/habit-mapper';

const TEMPLATE_INCLUDE = {
  habits: {
    include: { lifeArea: { select: HABIT_LIFE_AREA_SELECT } },
    orderBy: { sortOrder: 'asc' as const },
  },
} as const;

type TemplateWithHabits = Prisma.GoalTemplateGetPayload<{
  include: typeof TEMPLATE_INCLUDE;
}>;

function toTemplateResponse(row: TemplateWithHabits): GoalTemplateResponse {
  return {
    id: row.id,
    organizationId: row.organizationId,
    coachId: row.coachId,
    title: row.title,
    description: row.description,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    habits: row.habits.map((h) => ({
      id: h.id,
      lifeAreaId: h.lifeAreaId,
      lifeArea: { ...h.lifeArea },
      title: h.title,
      notes: h.notes,
      sortOrder: h.sortOrder,
      ...toFrequency(h.frequencyType, h.frequencyConfig),
    })),
  };
}

@Injectable()
export class GoalTemplatesService {
  private readonly logger = new Logger(GoalTemplatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
  ) {}

  async list(coach: User, archived = false): Promise<GoalTemplateListResponse> {
    const organizationId = requireOrganizationId(coach);
    const rows = await this.prisma.withTenantContext(coach, (tx) =>
      tx.goalTemplate.findMany({
        where: { organizationId, coachId: coach.id, isArchived: archived },
        include: TEMPLATE_INCLUDE,
        orderBy: { createdAt: 'desc' },
      }),
    );
    return { templates: rows.map(toTemplateResponse) };
  }

  async create(
    coach: User,
    input: GoalTemplateCreateRequest,
  ): Promise<GoalTemplateResponse> {
    const organizationId = requireOrganizationId(coach);
    const created = await this.prisma.withTenantContext(coach, async (tx) => {
      await this.assertSharedLifeAreas(tx, organizationId, input.habits);
      return tx.goalTemplate.create({
        data: {
          organizationId,
          coachId: coach.id,
          title: input.title,
          description: input.description ?? null,
          habits: {
            create: input.habits.map((h, index) => ({
              organizationId,
              lifeAreaId: h.lifeAreaId,
              title: h.title,
              notes: h.notes ?? null,
              frequencyType: h.frequencyType,
              frequencyConfig: toFrequencyConfigJson(h),
              sortOrder: index,
            })),
          },
        },
        include: TEMPLATE_INCLUDE,
      });
    });
    this.logger.log(`Coach ${coach.id} created goal template ${created.id}`);
    return toTemplateResponse(created);
  }

  async update(
    coach: User,
    templateId: string,
    input: GoalTemplateUpdateRequest,
  ): Promise<GoalTemplateResponse> {
    const organizationId = requireOrganizationId(coach);
    const updated = await this.prisma.withTenantContext(coach, async (tx) => {
      const existing = await tx.goalTemplate.findFirst({
        where: { id: templateId, organizationId, coachId: coach.id },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException('Goal template not found');
      }
      if (input.habits) {
        await this.assertSharedLifeAreas(tx, organizationId, input.habits);
        await tx.goalTemplateHabit.deleteMany({
          where: { organizationId, templateId },
        });
        await tx.goalTemplateHabit.createMany({
          data: input.habits.map((h, index) => ({
            organizationId,
            templateId,
            lifeAreaId: h.lifeAreaId,
            title: h.title,
            notes: h.notes ?? null,
            frequencyType: h.frequencyType,
            frequencyConfig: toFrequencyConfigJson(h),
            sortOrder: index,
          })),
        });
      }
      return tx.goalTemplate.update({
        where: { id: templateId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
        },
        include: TEMPLATE_INCLUDE,
      });
    });
    return toTemplateResponse(updated);
  }

  async setArchived(
    coach: User,
    templateId: string,
    input: GoalArchiveRequest,
  ): Promise<GoalTemplateResponse> {
    const organizationId = requireOrganizationId(coach);
    const updated = await this.prisma.withTenantContext(coach, async (tx) => {
      const existing = await tx.goalTemplate.findFirst({
        where: { id: templateId, organizationId, coachId: coach.id },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException('Goal template not found');
      }
      return tx.goalTemplate.update({
        where: { id: templateId },
        data: { isArchived: input.isArchived },
        include: TEMPLATE_INCLUDE,
      });
    });
    return toTemplateResponse(updated);
  }

  async assign(
    coach: User,
    templateId: string,
    input: GoalTemplateAssignRequest,
  ): Promise<GoalTemplateAssignResponse> {
    const organizationId = requireOrganizationId(coach);
    const uniqueMemberIds = [...new Set(input.memberIds)];

    const goals = await this.prisma.withTenantContext(coach, async (tx) => {
      const template = await tx.goalTemplate.findFirst({
        where: {
          id: templateId,
          organizationId,
          coachId: coach.id,
          isArchived: false,
        },
        include: TEMPLATE_INCLUDE,
      });
      if (!template) {
        throw new NotFoundException('Goal template not found');
      }

      const assignments = await tx.coachMemberAssignment.findMany({
        where: {
          organizationId,
          coachId: coach.id,
          memberId: { in: uniqueMemberIds },
          unassignedAt: null,
        },
        select: { memberId: true },
      });
      if (assignments.length !== uniqueMemberIds.length) {
        throw new ForbiddenException(
          'One or more selected members are not assigned to you',
        );
      }

      const createdGoals: GoalResponse[] = [];
      for (const memberId of uniqueMemberIds) {
        const goal = await tx.goal.create({
          data: {
            organizationId,
            userId: memberId,
            coachId: coach.id,
            title: input.titleOverride ?? template.title,
            description:
              input.descriptionOverride !== undefined
                ? input.descriptionOverride
                : template.description,
          },
        });
        for (const item of template.habits) {
          const freq = toFrequency(item.frequencyType, item.frequencyConfig);
          await tx.habit.create({
            data: {
              organizationId,
              userId: memberId,
              lifeAreaId: item.lifeAreaId,
              goalId: goal.id,
              coachId: coach.id,
              title: item.title,
              notes: item.notes,
              frequencyType: item.frequencyType,
              frequencyConfig: toFrequencyConfigJson(freq),
            },
          });
        }
        const full = await tx.goal.findFirstOrThrow({
          where: { id: goal.id, organizationId, userId: memberId },
          include: {
            organization: { select: { name: true, type: true } },
            coach: { select: { name: true } },
            habits: {
              include: HABIT_INCLUDE,
              orderBy: { createdAt: 'asc' },
            },
          },
        });
        createdGoals.push({
          id: full.id,
          organizationId: full.organizationId,
          organizationName: full.organization.name,
          organizationType: full.organization.type,
          userId: full.userId,
          coachId: full.coachId,
          coachName: full.coach?.name ?? null,
          title: full.title,
          description: full.description,
          isArchived: full.isArchived,
          createdAt: full.createdAt,
          updatedAt: full.updatedAt,
          habits: full.habits.map((h) => toHabitResponse(h, 0)),
        });
      }
      return createdGoals;
    });

    this.logger.log(
      `Coach ${coach.id} assigned template ${templateId} to ${goals.length} member(s)`,
    );
    await this.notifier.notify(
      ...goals.map((goal) => coachGoalNews(goal, coach.name)),
    );
    return { assignedCount: goals.length, goals };
  }

  private async assertSharedLifeAreas(
    tx: Prisma.TransactionClient,
    organizationId: string,
    habits: readonly GoalTemplateHabitInput[],
  ): Promise<void> {
    const areaIds = [...new Set(habits.map((h) => h.lifeAreaId))];
    const found = await tx.lifeArea.findMany({
      where: {
        organizationId,
        id: { in: areaIds },
        userId: null,
        isArchived: false,
      },
      select: { id: true },
    });
    if (found.length !== areaIds.length) {
      throw new BadRequestException(
        'Template habits must use active shared organization life areas',
      );
    }
  }
}
