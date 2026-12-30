import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { User } from '@repo/db';
import type { PrismaService } from '../database/prisma.service';
import type { NotifierService } from '../notifications/notifier.service';
import type { AiJobsService } from '../ai-coaching/ai-jobs.service';
import { GoalsService } from './goals.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const COACH = '33333333-3333-4333-8333-333333333333';
const AREA = '44444444-4444-4444-8444-444444444444';

const member = { id: MEMBER, organizationId: ORG, role: 'MEMBER' } as User;
const coach = { id: COACH, organizationId: ORG, role: 'COACH' } as User;

function harness() {
  const tx = {
    goal: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findFirstOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    habit: { create: jest.fn() },
    lifeArea: { findMany: jest.fn(), findFirst: jest.fn() },
    coachMemberAssignment: { findFirst: jest.fn() },
    organizationMembership: { updateMany: jest.fn() },
    userProfile: { findFirst: jest.fn(), upsert: jest.fn() },
  };
  const prisma = {
    withTenantContext: jest.fn((_u: User, fn: (c: typeof tx) => unknown) =>
      fn(tx),
    ),
    withMemberCrossOrgContext: jest.fn(
      (_u: User, fn: (c: typeof tx) => unknown) => fn(tx),
    ),
  };
  const jobs = {
    reserve: jest.fn(),
    enqueue: jest.fn(),
  };
  return {
    service: new GoalsService(
      prisma as unknown as PrismaService,
      jobs as unknown as AiJobsService,
      { notify: jest.fn() } as unknown as NotifierService,
    ),
    tx,
    jobs,
  };
}

const goalRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'goal-1',
  organizationId: ORG,
  organization: { name: 'TechCorp', type: 'ORGANIZATION' as const },
  userId: MEMBER,
  coachId: null,
  coach: null,
  title: 'Sleep better',
  description: null,
  isArchived: false,
  createdAt: new Date('2026-12-27T00:00:00Z'),
  updatedAt: new Date('2026-12-27T00:00:00Z'),
  habits: [],
  ...overrides,
});

describe('GoalsService', () => {
  it('creates a personal goal, syncs profile goals, and queues recommendations refresh', async () => {
    const { service, tx, jobs } = harness();
    tx.goal.create.mockResolvedValue(goalRow());
    tx.goal.findMany.mockResolvedValue([{ title: 'Sleep better' }]);
    tx.userProfile.findFirst.mockResolvedValue({
      jobTitle: 'Designer',
      goals: [],
      stressLevel: 5,
      triggerHash: null,
    });
    jobs.enqueue.mockResolvedValue({ status: 'QUEUED' });

    const res = await service.createForMember(member, {
      title: 'Sleep better',
    });
    expect(res.goal.title).toBe('Sleep better');
    expect(res.refreshQueued).toBe(true);
    expect(tx.userProfile.upsert).toHaveBeenCalled();
    expect(jobs.reserve).toHaveBeenCalled();
    expect(jobs.enqueue).toHaveBeenCalled();
  });

  it('prevents a member from editing a coach-assigned goal', async () => {
    const { service, tx } = harness();
    tx.goal.findFirst.mockResolvedValue({ id: 'goal-1', coachId: COACH });

    await expect(
      service.updateForMember(member, 'goal-1', { title: 'Edit' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks a coach from creating a goal for an unassigned member', async () => {
    const { service, tx } = harness();
    tx.coachMemberAssignment.findFirst.mockResolvedValue(null);

    await expect(
      service.createForCoach(coach, MEMBER, { title: 'Plan' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects coach-assigned habits using a non-shared or archived life area', async () => {
    const { service, tx } = harness();
    tx.coachMemberAssignment.findFirst.mockResolvedValue({ id: 'a-1' });
    tx.lifeArea.findMany.mockResolvedValue([]);

    await expect(
      service.createForCoach(coach, MEMBER, {
        title: 'Plan',
        habits: [
          {
            lifeAreaId: AREA,
            title: 'Stretch',
            frequencyType: 'DAILY',
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when a coach updates a goal not assigned by them', async () => {
    const { service, tx } = harness();
    tx.coachMemberAssignment.findFirst.mockResolvedValue({ id: 'a-1' });
    tx.goal.findFirst.mockResolvedValue(null);

    await expect(
      service.updateForCoach(coach, MEMBER, 'goal-other', { title: 'Edit' }),
    ).rejects.toThrow(NotFoundException);
  });
});
