import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@repo/db';
import type {
  CoachAssignmentCreateRequest,
  CoachAssignmentListResponse,
  CoachAssignmentResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { NotifierService } from '../notifications/notifier.service';
import { requireOrganizationId } from '../habits/habit-mapper';

@Injectable()
export class CoachAssignmentsService {
  private readonly logger = new Logger(CoachAssignmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
  ) {}

  async list(caller: User): Promise<CoachAssignmentListResponse> {
    const organizationId = requireOrganizationId(caller);

    return this.prisma.withTenantContext(caller, async (tx) => {
      const assignmentWhere =
        caller.role === 'ORG_ADMIN'
          ? { organizationId, unassignedAt: null }
          : caller.role === 'COACH'
            ? { organizationId, coachId: caller.id, unassignedAt: null }
            : { organizationId, memberId: caller.id, unassignedAt: null };

      const rows = await tx.coachMemberAssignment.findMany({
        where: assignmentWhere,
        include: {
          coach: { select: { name: true } },
          member: { select: { name: true } },
        },
        orderBy: { assignedAt: 'asc' },
      });

      const assignments: CoachAssignmentResponse[] = rows.map((row) => ({
        id: row.id,
        organizationId: row.organizationId,
        coachId: row.coachId,
        coachName: row.coach.name,
        memberId: row.memberId,
        memberName: row.member.name,
        assignedAt: row.assignedAt,
      }));

      if (caller.role !== 'ORG_ADMIN') {
        return { assignments, coaches: [], members: [] };
      }

      const memberships = await tx.organizationMembership.findMany({
        where: {
          organizationId,
          status: 'ACTIVE',
          role: { in: ['COACH', 'MEMBER'] },
        },
        select: {
          role: true,
          user: { select: { id: true, name: true, email: true } },
        },
        orderBy: { joinedAt: 'asc' },
      });

      return {
        assignments,
        coaches: memberships
          .filter((m) => m.role === 'COACH')
          .map((m) => m.user),
        members: memberships
          .filter((m) => m.role === 'MEMBER')
          .map((m) => m.user),
      };
    });
  }

  async assign(
    caller: User,
    input: CoachAssignmentCreateRequest,
  ): Promise<CoachAssignmentResponse> {
    const organizationId = requireOrganizationId(caller);
    const now = new Date();

    const row = await this.prisma.withTenantContext(caller, async (tx) => {
      const [coachMembership, memberMembership] = await Promise.all([
        tx.organizationMembership.findFirst({
          where: {
            organizationId,
            userId: input.coachId,
            role: 'COACH',
            status: 'ACTIVE',
          },
          select: { userId: true },
        }),
        tx.organizationMembership.findFirst({
          where: {
            organizationId,
            userId: input.memberId,
            role: 'MEMBER',
            status: 'ACTIVE',
          },
          select: { userId: true },
        }),
      ]);

      if (!coachMembership) {
        throw new BadRequestException(
          'Selected coach is not an active coach in this organization',
        );
      }
      if (!memberMembership) {
        throw new BadRequestException(
          'Selected member is not an active member in this organization',
        );
      }

      return tx.coachMemberAssignment.upsert({
        where: {
          organizationId_coachId_memberId: {
            organizationId,
            coachId: input.coachId,
            memberId: input.memberId,
          },
        },
        update: { unassignedAt: null, assignedAt: now },
        create: {
          organizationId,
          coachId: input.coachId,
          memberId: input.memberId,
          assignedAt: now,
        },
        include: {
          coach: { select: { name: true } },
          member: { select: { name: true } },
        },
      });
    });

    this.logger.log(
      `Assigned member ${input.memberId} to coach ${input.coachId} in org ${organizationId}`,
    );
    await this.notifier.notify({
      kind: 'MEMBER_JOINED',
      organizationId,
      userId: row.coachId,
      title: `${row.member.name} is now in your group`,
      body: 'Say hello, and give them a first goal.',
      link: `/coach/members/${row.memberId}`,
      eventKey: `assignment:${row.id}:${row.assignedAt.toISOString()}`,
    });

    return {
      id: row.id,
      organizationId: row.organizationId,
      coachId: row.coachId,
      coachName: row.coach.name,
      memberId: row.memberId,
      memberName: row.member.name,
      assignedAt: row.assignedAt,
    };
  }

  async unassign(
    caller: User,
    coachId: string,
    memberId: string,
  ): Promise<{ success: boolean }> {
    const organizationId = requireOrganizationId(caller);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.coachMemberAssignment.findFirst({
        where: { organizationId, coachId, memberId, unassignedAt: null },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException('Active coach assignment not found');
      }

      // Immediately end coach roster access (Q3 lifecycle)
      await tx.coachMemberAssignment.update({
        where: { id: existing.id },
        data: { unassignedAt: now },
      });

      // Archive goals and habits assigned by this coach immediately
      await tx.goal.updateMany({
        where: { organizationId, userId: memberId, coachId, isArchived: false },
        data: { isArchived: true },
      });
      await tx.habit.updateMany({
        where: { organizationId, userId: memberId, coachId, isArchived: false },
        data: { isArchived: true },
      });

      // Revoke any active sharing consent granted to this coach
      await tx.sharingConsent.updateMany({
        where: { organizationId, userId: memberId, coachId, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    this.logger.log(
      `Unassigned member ${memberId} from coach ${coachId} in org ${organizationId}`,
    );
    return { success: true };
  }
}
