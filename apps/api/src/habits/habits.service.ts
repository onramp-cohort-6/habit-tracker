import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, User } from '@repo/db';
import type {
  Frequency,
  HabitArchiveRequest,
  HabitCreateRequest,
  HabitListRequest,
  HabitListResponse,
  HabitResponse,
  HabitUpdateRequest,
  LifeAreaListResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { calculateStreak, localDateFor } from '../dashboard';
import type { AnalyticsCheckIn } from '../dashboard/analytics.types';
import {
  HABIT_LIFE_AREA_SELECT,
  fromDbDate,
  requireOrganizationId,
  toAnalyticsHabit,
  toFrequencyConfigJson,
  toHabitResponse,
} from './habit-mapper';

export type CreateHabitInternalInput = Frequency & {
  organizationId: string;
  userId: string;
  lifeAreaId: string;
  title: string;
  notes?: string | null;
  parentHabitId?: string | null;
};

@Injectable()
export class HabitsService {
  private readonly logger = new Logger(HabitsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async listLifeAreas(user: User): Promise<LifeAreaListResponse> {
    const organizationId = requireOrganizationId(user);

    const lifeAreas = await this.prisma.withTenantContext(user, (tx) =>
      tx.lifeArea.findMany({
        where: {
          organizationId,
          isArchived: false,
          OR: [{ userId: null }, { userId: user.id }],
        },
        orderBy: { sortOrder: 'asc' },
      }),
    );

    return { lifeAreas };
  }

  async listHabits(
    user: User,
    query: HabitListRequest,
  ): Promise<HabitListResponse> {
    const organizationId = requireOrganizationId(user);

    const where: Prisma.HabitWhereInput = {
      organizationId,
      userId: user.id,
      isArchived: query.archived,
      ...(query.lifeAreaId ? { lifeAreaId: query.lifeAreaId } : {}),
      ...(query.q ? { title: { contains: query.q, mode: 'insensitive' } } : {}),
    };

    const { rows, checkInRows } = await this.prisma.withTenantContext(
      user,
      async (tx) => {
        const rows = await tx.habit.findMany({
          where,
          include: {
            lifeArea: { select: HABIT_LIFE_AREA_SELECT },
          },
          orderBy: { createdAt: 'desc' },
        });
        if (rows.length === 0) {
          return { rows, checkInRows: [] };
        }
        const checkInRows = await tx.habitCheckIn.findMany({
          where: {
            organizationId,
            userId: user.id,
            habitId: { in: rows.map((row) => row.id) },
            status: 'COMPLETED',
          },
          select: {
            habitId: true,
            checkInDate: true,
            status: true,
          },
        });
        return { rows, checkInRows };
      },
    );

    if (rows.length === 0) {
      return { habits: [], total: 0 };
    }

    const analyticsCheckIns: AnalyticsCheckIn[] = checkInRows.map((c) => ({
      habitId: c.habitId,
      checkInDate: fromDbDate(c.checkInDate),
      status: c.status,
    }));

    const today = localDateFor(new Date(), user.timezone || 'UTC');
    const habits = rows.map((row) => {
      const streak = calculateStreak(
        toAnalyticsHabit(row),
        analyticsCheckIns,
        today,
      );
      return toHabitResponse(row, streak.currentStreak);
    });

    return { habits, total: habits.length };
  }

  async createHabit(
    tx: Prisma.TransactionClient | PrismaService,
    data: CreateHabitInternalInput,
  ): Promise<HabitResponse> {
    const area = await tx.lifeArea.findFirst({
      where: {
        id: data.lifeAreaId,
        organizationId: data.organizationId,
        isArchived: false,
        OR: [{ userId: null }, { userId: data.userId }],
      },
      select: { id: true },
    });

    if (!area) {
      throw new BadRequestException(
        'Life area not found or not accessible in your organization',
      );
    }

    if (data.parentHabitId) {
      const parentHabit = await tx.habit.findFirst({
        where: {
          id: data.parentHabitId,
          organizationId: data.organizationId,
          userId: data.userId,
        },
        select: { id: true },
      });

      if (!parentHabit) {
        throw new BadRequestException(
          'Parent habit not found in your organization',
        );
      }
    }

    const created = await tx.habit.create({
      data: {
        organizationId: data.organizationId,
        userId: data.userId,
        lifeAreaId: data.lifeAreaId,
        title: data.title,
        notes: data.notes ?? null,
        frequencyType: data.frequencyType,
        frequencyConfig: toFrequencyConfigJson(data),
        parentHabitId: data.parentHabitId ?? null,
      },
      include: {
        lifeArea: { select: HABIT_LIFE_AREA_SELECT },
      },
    });

    this.logger.log(
      `Created habit ${created.id} for user ${data.userId} in org ${data.organizationId}`,
    );

    return toHabitResponse(created, 0);
  }

  async create(user: User, input: HabitCreateRequest): Promise<HabitResponse> {
    const organizationId = requireOrganizationId(user);
    return this.prisma.withTenantContext(user, (tx) =>
      this.createHabit(tx, {
        ...input,
        organizationId,
        userId: user.id,
      }),
    );
  }

  async update(
    user: User,
    habitId: string,
    input: HabitUpdateRequest,
  ): Promise<HabitResponse> {
    const organizationId = requireOrganizationId(user);

    const updated = await this.prisma.withTenantContext(user, async (tx) => {
      const existing = await tx.habit.findFirst({
        where: {
          id: habitId,
          organizationId,
          userId: user.id,
        },
        select: { id: true },
      });

      if (!existing) {
        throw new NotFoundException('Habit not found');
      }

      const area = await tx.lifeArea.findFirst({
        where: {
          id: input.lifeAreaId,
          organizationId,
          isArchived: false,
          OR: [{ userId: null }, { userId: user.id }],
        },
        select: { id: true },
      });

      if (!area) {
        throw new BadRequestException(
          'Life area not found or not accessible in your organization',
        );
      }

      return tx.habit.update({
        where: { id: habitId },
        data: {
          lifeAreaId: input.lifeAreaId,
          title: input.title,
          notes: input.notes ?? null,
          frequencyType: input.frequencyType,
          frequencyConfig: toFrequencyConfigJson(input),
        },
        include: {
          lifeArea: { select: HABIT_LIFE_AREA_SELECT },
        },
      });
    });

    this.logger.log(`Updated habit ${updated.id} for user ${user.id}`);

    return toHabitResponse(updated);
  }

  async setArchived(
    user: User,
    habitId: string,
    input: HabitArchiveRequest,
  ): Promise<HabitResponse> {
    const organizationId = requireOrganizationId(user);

    const updated = await this.prisma.withTenantContext(user, async (tx) => {
      const existing = await tx.habit.findFirst({
        where: {
          id: habitId,
          organizationId,
          userId: user.id,
        },
        select: { id: true },
      });

      if (!existing) {
        throw new NotFoundException('Habit not found');
      }

      return tx.habit.update({
        where: { id: habitId },
        data: { isArchived: input.isArchived },
        include: {
          lifeArea: { select: HABIT_LIFE_AREA_SELECT },
        },
      });
    });

    this.logger.log(
      `${input.isArchived ? 'Archived' : 'Restored'} habit ${updated.id} for user ${user.id}`,
    );

    return toHabitResponse(updated);
  }
}
