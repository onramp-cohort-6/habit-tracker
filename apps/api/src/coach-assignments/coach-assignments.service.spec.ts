import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { User } from '@repo/db';
import type { PrismaService } from '../database/prisma.service';
import type { NotifierService } from '../notifications/notifier.service';
import { CoachAssignmentsService } from './coach-assignments.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const COACH = '22222222-2222-4222-8222-222222222222';
const MEMBER = '33333333-3333-4333-8333-333333333333';
const admin = {
  id: '44444444-4444-4444-8444-444444444444',
  organizationId: ORG,
  role: 'ORG_ADMIN',
} as User;

function harness() {
  const tx = {
    coachMemberAssignment: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    organizationMembership: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    goal: { updateMany: jest.fn() },
    habit: { updateMany: jest.fn() },
    sharingConsent: { updateMany: jest.fn() },
  };
  const prisma = {
    withTenantContext: jest.fn((_u: User, fn: (c: typeof tx) => unknown) =>
      fn(tx),
    ),
    $transaction: jest.fn((fn: (c: typeof tx) => unknown) => fn(tx)),
  };
  return {
    service: new CoachAssignmentsService(
      prisma as unknown as PrismaService,
      { notify: jest.fn() } as unknown as NotifierService,
    ),
    tx,
  };
}

describe('CoachAssignmentsService', () => {
  it('assigns an active coach to an active member in the same org', async () => {
    const { service, tx } = harness();
    tx.organizationMembership.findFirst
      .mockResolvedValueOnce({ userId: COACH })
      .mockResolvedValueOnce({ userId: MEMBER });
    tx.coachMemberAssignment.upsert.mockResolvedValue({
      id: 'assign-1',
      organizationId: ORG,
      coachId: COACH,
      memberId: MEMBER,
      assignedAt: new Date('2026-12-27T00:00:00Z'),
      coach: { name: 'Coach A' },
      member: { name: 'Member B' },
    });

    const result = await service.assign(admin, {
      coachId: COACH,
      memberId: MEMBER,
    });
    expect(result.coachName).toBe('Coach A');
    expect(result.memberName).toBe('Member B');
  });

  it('rejects assigning when coach or member is not active in the org', async () => {
    const { service, tx } = harness();
    tx.organizationMembership.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ userId: MEMBER });

    await expect(
      service.assign(admin, { coachId: COACH, memberId: MEMBER }),
    ).rejects.toThrow(BadRequestException);
  });

  it('unassigns, archives coach goals/habits, and revokes per-coach sharing', async () => {
    const { service, tx } = harness();
    tx.coachMemberAssignment.findFirst.mockResolvedValue({ id: 'assign-1' });

    await expect(service.unassign(admin, COACH, MEMBER)).resolves.toEqual({
      success: true,
    });
    expect(tx.coachMemberAssignment.update).toHaveBeenCalled();
    expect(tx.goal.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: ORG,
        userId: MEMBER,
        coachId: COACH,
        isArchived: false,
      },
      data: { isArchived: true },
    });
    expect(tx.habit.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: ORG,
        userId: MEMBER,
        coachId: COACH,
        isArchived: false,
      },
      data: { isArchived: true },
    });
    expect(tx.sharingConsent.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: ORG,
        userId: MEMBER,
        coachId: COACH,
        revokedAt: null,
      },
      data: expect.objectContaining({
        revokedAt: expect.any(Date) as Date,
      }) as unknown,
    });
  });

  it('throws NotFoundException when unassigning a non-existent assignment', async () => {
    const { service, tx } = harness();
    tx.coachMemberAssignment.findFirst.mockResolvedValue(null);
    await expect(service.unassign(admin, COACH, MEMBER)).rejects.toThrow(
      NotFoundException,
    );
  });
});
