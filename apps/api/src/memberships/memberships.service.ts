import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createDefaultLifeAreas, Prisma, type User } from '@repo/db';
import type {
  MembershipLeaveRequest,
  MembershipLeaveResponse,
  MembershipListResponse,
  UserResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { AuthService } from '../auth/auth.service';
import { SessionService } from '../auth/session.service';
import {
  sortMemberships,
  toMembershipResponse,
  userMembershipSelect,
} from '../auth/to-user-response';
import { uniqueSlug } from '../common';

const PERSONAL_WORKSPACE_NAME = 'Personal Workspace';

@Injectable()
export class MembershipsService {
  private readonly logger = new Logger(MembershipsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
  ) {}

  async list(caller: User): Promise<MembershipListResponse> {
    const rawMemberships = await this.prisma.organizationMembership.findMany({
      where: { userId: caller.id, status: 'ACTIVE' },
      select: userMembershipSelect,
    });
    const memberships =
      sortMemberships(rawMemberships).map(toMembershipResponse);
    return {
      activeOrganizationId: caller.organizationId,
      memberships,
    };
  }

  async switchWorkspace(
    caller: User,
    sessionId: string | undefined,
    organizationId: string,
  ): Promise<UserResponse> {
    if (!sessionId) {
      throw new ForbiddenException('Active session is required to switch');
    }

    const membership = await this.prisma.organizationMembership.findUnique({
      where: {
        userId_organizationId: { userId: caller.id, organizationId },
      },
      select: { organizationId: true, role: true, status: true },
    });

    if (!membership || membership.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'You do not have an active membership in this organization',
      );
    }

    await this.sessionService.setActiveOrganization(
      sessionId,
      membership.organizationId,
    );

    this.logger.log(
      `User ${caller.id} switched workspace to organization ${organizationId}`,
    );

    return this.authService.getCurrentUser({
      ...caller,
      organizationId: membership.organizationId,
      role: membership.role,
    });
  }

  async leaveOrganization(
    caller: User,
    organizationId: string,
    input: MembershipLeaveRequest,
  ): Promise<MembershipLeaveResponse> {
    const membership = await this.prisma.organizationMembership.findUnique({
      where: {
        userId_organizationId: { userId: caller.id, organizationId },
      },
      include: { organization: { select: { id: true, type: true } } },
    });

    if (!membership || membership.status !== 'ACTIVE') {
      throw new NotFoundException('Active membership not found');
    }

    if (membership.organization.type === 'PERSONAL') {
      throw new BadRequestException('You cannot leave your personal workspace');
    }

    if (membership.role === 'ORG_ADMIN') {
      const remainingAdmins = await this.prisma.organizationMembership.count({
        where: {
          organizationId,
          role: 'ORG_ADMIN',
          status: 'ACTIVE',
          userId: { not: caller.id },
        },
      });
      if (remainingAdmins === 0) {
        throw new BadRequestException(
          'You cannot leave as the last administrator of this organization',
        );
      }
    }

    const now = new Date();
    const { archivedHabitsCount, copiedHabitsCount, fallback } =
      await this.prisma.$transaction(async (tx) => {
        await tx.organizationMembership.update({
          where: { id: membership.id },
          data: { status: 'LEFT', leftAt: now },
        });

        await tx.sharingConsent.updateMany({
          where: {
            organizationId,
            userId: caller.id,
            revokedAt: null,
          },
          data: { revokedAt: now },
        });

        await tx.coachMemberAssignment.updateMany({
          where: {
            organizationId,
            OR: [{ memberId: caller.id }, { coachId: caller.id }],
            unassignedAt: null,
          },
          data: { unassignedAt: now },
        });

        await tx.goal.updateMany({
          where: {
            organizationId,
            userId: caller.id,
            isArchived: false,
          },
          data: { isArchived: true },
        });

        const activeHabits = await tx.habit.findMany({
          where: {
            organizationId,
            userId: caller.id,
            isArchived: false,
          },
          include: {
            lifeArea: {
              select: {
                key: true,
                name: true,
                colorHex: true,
                sortOrder: true,
              },
            },
          },
        });

        let archivedCount = 0;
        if (activeHabits.length > 0) {
          const archived = await tx.habit.updateMany({
            where: {
              organizationId,
              userId: caller.id,
              isArchived: false,
            },
            data: { isArchived: true },
          });
          archivedCount = archived.count;
        }

        let copiedCount = 0;
        if (input.keepPersonalCopy && activeHabits.length > 0) {
          const personalOrgId = await this.ensurePersonalOrganization(
            tx,
            caller,
          );
          if (personalOrgId) {
            copiedCount = await this.copyHabitsToPersonal(
              tx,
              caller.id,
              personalOrgId,
              activeHabits,
            );
          }
        }

        const remaining = await tx.organizationMembership.findMany({
          where: { userId: caller.id, status: 'ACTIVE' },
          select: {
            organizationId: true,
            role: true,
            joinedAt: true,
            organization: { select: { type: true } },
          },
          orderBy: { joinedAt: 'asc' },
        });
        const nextFallback =
          remaining.find((m) => m.organization.type === 'PERSONAL') ??
          remaining[0] ??
          null;

        const currentUser = await tx.user.findUnique({
          where: { id: caller.id },
          select: { organizationId: true },
        });
        if (currentUser?.organizationId === organizationId) {
          await tx.user.update({
            where: { id: caller.id },
            data: {
              organizationId: nextFallback?.organizationId ?? null,
              role: nextFallback?.role ?? 'MEMBER',
            },
          });
        }

        return {
          archivedHabitsCount: archivedCount,
          copiedHabitsCount: copiedCount,
          fallback: nextFallback,
        };
      });

    await this.sessionService.switchUserSessionsFromOrganization(
      caller.id,
      organizationId,
      fallback?.organizationId ?? null,
    );

    const nextCaller: User = fallback
      ? {
          ...caller,
          organizationId: fallback.organizationId,
          role: fallback.role,
        }
      : { ...caller, organizationId: null };

    this.logger.log(
      `User ${caller.id} left organization ${organizationId} (archived: ${archivedHabitsCount}, copied: ${copiedHabitsCount})`,
    );

    return {
      leftOrganizationId: organizationId,
      archivedHabitsCount,
      copiedHabitsCount,
      user: await this.authService.getCurrentUser(nextCaller),
    };
  }

  private async ensurePersonalOrganization(
    tx: Prisma.TransactionClient,
    caller: User,
  ): Promise<string | null> {
    const existing = await tx.organizationMembership.findFirst({
      where: {
        userId: caller.id,
        status: 'ACTIVE',
        organization: { type: 'PERSONAL' },
      },
      select: { organizationId: true },
    });
    if (existing) {
      return existing.organizationId;
    }

    // Organization.createdById is unique: if the user already created a non-personal org,
    // they cannot own a second Organization row.
    const createdOrg = await tx.organization.findUnique({
      where: { createdById: caller.id },
      select: { id: true, type: true },
    });
    if (createdOrg) {
      return null;
    }

    const personalOrg = await tx.organization.create({
      data: {
        name: PERSONAL_WORKSPACE_NAME,
        type: 'PERSONAL',
        status: 'ACTIVE',
        slug: uniqueSlug(caller.name),
        createdById: caller.id,
        approvedAt: new Date(),
      },
    });
    await tx.organizationMembership.create({
      data: {
        userId: caller.id,
        organizationId: personalOrg.id,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
    await createDefaultLifeAreas(tx, personalOrg.id);
    return personalOrg.id;
  }

  private async copyHabitsToPersonal(
    tx: Prisma.TransactionClient,
    userId: string,
    personalOrgId: string,
    habits: Array<{
      title: string;
      notes: string | null;
      frequencyType: Prisma.HabitCreateInput['frequencyType'];
      frequencyConfig: Prisma.JsonValue;
      lifeArea: {
        key: string | null;
        name: string;
        colorHex: string;
        sortOrder: number;
      };
    }>,
  ): Promise<number> {
    const targetAreas = await tx.lifeArea.findMany({
      where: {
        organizationId: personalOrgId,
        OR: [{ userId: null }, { userId }],
      },
    });
    const byKey = new Map(
      targetAreas
        .filter((area) => area.key !== null)
        .map((area) => [area.key!, area.id]),
    );
    const byName = new Map(
      targetAreas.map((area) => [area.name.trim().toLowerCase(), area.id]),
    );
    let nextSortOrder = Math.max(0, ...targetAreas.map((a) => a.sortOrder)) + 1;
    const fallbackAreaId = byKey.get('career') ?? targetAreas[0]?.id;

    let copied = 0;
    for (const habit of habits) {
      let targetAreaId =
        (habit.lifeArea.key ? byKey.get(habit.lifeArea.key) : undefined) ??
        byName.get(habit.lifeArea.name.trim().toLowerCase());

      if (!targetAreaId) {
        const createdArea = await tx.lifeArea.create({
          data: {
            organizationId: personalOrgId,
            userId,
            name: habit.lifeArea.name,
            colorHex: habit.lifeArea.colorHex,
            sortOrder: nextSortOrder++,
          },
        });
        targetAreaId = createdArea.id;
        byName.set(habit.lifeArea.name.trim().toLowerCase(), targetAreaId);
      }

      if (!targetAreaId && !fallbackAreaId) {
        continue;
      }

      await tx.habit.create({
        data: {
          organizationId: personalOrgId,
          userId,
          lifeAreaId: targetAreaId ?? fallbackAreaId!,
          title: habit.title,
          notes: habit.notes,
          frequencyType: habit.frequencyType,
          frequencyConfig:
            habit.frequencyConfig === null
              ? Prisma.JsonNull
              : (habit.frequencyConfig as Prisma.InputJsonValue),
        },
      });
      copied++;
    }
    return copied;
  }
}
