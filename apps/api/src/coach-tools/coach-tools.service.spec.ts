import { ForbiddenException } from '@nestjs/common';
import type { User } from '@repo/db';
import type { PrismaService } from '../database/prisma.service';
import { CoachToolsService } from './coach-tools.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const COACH = '22222222-2222-4222-8222-222222222222';
const MEMBER = '33333333-3333-4333-8333-333333333333';
const coach = {
  id: COACH,
  organizationId: ORG,
  role: 'COACH',
  timezone: 'UTC',
} as User;

function harness() {
  const tx = {
    coachMemberAssignment: { findMany: jest.fn(), findFirst: jest.fn() },
    sharingConsent: { findMany: jest.fn(), findFirst: jest.fn() },
    goal: { findMany: jest.fn() },
    habit: { findMany: jest.fn() },
    habitCheckIn: { findMany: jest.fn() },
    aiHabitAdjustment: { findMany: jest.fn() },
    lifeArea: { findMany: jest.fn() },
    $queryRaw: jest.fn(),
  };
  const prisma = {
    withTenantContext: jest.fn((_u: User, fn: (c: typeof tx) => unknown) =>
      fn(tx),
    ),
  };
  return {
    service: new CoachToolsService(prisma as unknown as PrismaService),
    tx,
  };
}

describe('CoachToolsService', () => {
  it('flags members with <40% adherence on assigned habits as needing attention', async () => {
    const { service, tx } = harness();
    tx.coachMemberAssignment.findMany.mockResolvedValue([
      {
        memberId: MEMBER,
        assignedAt: new Date('2026-12-01T00:00:00Z'),
        member: { id: MEMBER, name: 'Maya' },
      },
    ]);
    tx.sharingConsent.findMany.mockResolvedValue([]);
    tx.goal.findMany.mockResolvedValue([{ userId: MEMBER }]);
    tx.habit.findMany.mockResolvedValue([
      {
        id: 'h-1',
        userId: MEMBER,
        lifeAreaId: 'area-1',
        isArchived: false,
        frequencyType: 'DAILY',
        frequencyConfig: null,
        createdAt: new Date('2026-11-01T00:00:00Z'),
      },
    ]);
    tx.habitCheckIn.findMany.mockResolvedValue([]);
    tx.aiHabitAdjustment.findMany.mockResolvedValue([{ userId: MEMBER }]);

    const res = await service.listMembers(coach);
    expect(res.members).toHaveLength(1);
    expect(res.members[0]).toMatchObject({
      memberId: MEMBER,
      sharingScope: 'NONE',
      needsAttention: true,
      assignedCompletionRate7d: 0,
      pendingAdjustmentsCount: 1,
    });
    expect(res.needsAttention).toHaveLength(1);
  });

  it('rejects opening a member who is not assigned to the coach', async () => {
    const { service, tx } = harness();
    tx.coachMemberAssignment.findFirst.mockResolvedValue(null);

    await expect(service.getMemberDetail(coach, MEMBER)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('returns null personalSummary and empty personal lists when sharingScope is NONE', async () => {
    const { service, tx } = harness();
    tx.coachMemberAssignment.findFirst.mockResolvedValue({
      memberId: MEMBER,
      assignedAt: new Date('2026-12-01T00:00:00Z'),
      member: { id: MEMBER, name: 'Maya' },
    });
    tx.sharingConsent.findFirst.mockResolvedValue(null);
    tx.lifeArea.findMany.mockResolvedValue([]);
    tx.goal.findMany.mockResolvedValue([]);
    tx.aiHabitAdjustment.findMany.mockResolvedValue([]);

    const detail = await service.getMemberDetail(coach, MEMBER);
    expect(detail.member.sharingScope).toBe('NONE');
    expect(detail.personalSummary).toBeNull();
    expect(detail.personalGoals).toEqual([]);
    expect(detail.personalHabits).toEqual([]);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });
});
