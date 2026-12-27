import { WeeklyInsightsScheduler } from './weekly-insights.scheduler';
import { PrismaService } from '../database/prisma.service';
import { WeeklyInsightsService } from './weekly-insights.service';
import { Queue } from 'bullmq';
import { AI_JOB_OPTIONS } from '../ai-coaching/ai-coaching.constants';

describe('WeeklyInsightsScheduler', () => {
  const prisma = {
    organization: { findMany: jest.fn() },
    organizationMembership: { findMany: jest.fn() },
  };
  const insights = { enqueue: jest.fn() };
  const queue = { upsertJobScheduler: jest.fn() };
  const scheduler = new WeeklyInsightsScheduler(
    prisma as unknown as PrismaService,
    insights as unknown as WeeklyInsightsService,
    queue as unknown as Queue,
  );
  beforeEach(() => jest.resetAllMocks());

  it('upserts one repeatable Monday 06:00 UTC schedule', async () => {
    await scheduler.register();
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'weekly-insights-monday',
      { pattern: '0 0 6 * * 1', tz: 'UTC' },
      expect.objectContaining({
        name: 'weekly-insights-monday',
        opts: AI_JOB_OPTIONS,
      }),
    );
  });

  it('does not register recurring production work when bootstrapped in tests', async () => {
    await scheduler.onApplicationBootstrap();
    expect(queue.upsertJobScheduler).not.toHaveBeenCalled();
  });

  it('scopes each member page by active organization and filters onboarded MEMBERs', async () => {
    prisma.organization.findMany.mockResolvedValue([
      { id: 'org1' },
      { id: 'org2' },
    ]);
    prisma.organizationMembership.findMany.mockImplementation(
      ({ where }: { where: { organizationId: string } }) =>
        Promise.resolve([
          {
            id: `mem-${where.organizationId}`,
            userId: `member-${where.organizationId}`,
          },
        ]),
    );
    await scheduler.enqueueMembers(new Date('2026-12-21T06:00:00Z'));
    expect(prisma.organization.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'ACTIVE' },
        select: { id: true },
        take: 100,
      }),
    );
    expect(prisma.organizationMembership.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: {
          organizationId: 'org1',
          role: 'MEMBER',
          status: 'ACTIVE',
          user: { onboardingCompleted: true },
        },
        select: { id: true, userId: true },
      }),
    );
    expect(insights.enqueue.mock.calls).toEqual([
      ['org1', 'member-org1', '2026-12-21'],
      ['org2', 'member-org2', '2026-12-21'],
    ]);
  });

  it('paginates members instead of silently truncating large organizations', async () => {
    prisma.organization.findMany.mockResolvedValue([{ id: 'org' }]);
    prisma.organizationMembership.findMany
      .mockResolvedValueOnce(
        Array.from({ length: 100 }, (_, index) => ({
          id: `mem-${index}`,
          userId: `member-${index}`,
        })),
      )
      .mockResolvedValueOnce([{ id: 'mem-100', userId: 'member-100' }]);
    await scheduler.enqueueMembers(new Date('2026-12-21T06:00:00Z'));
    expect(insights.enqueue).toHaveBeenCalledTimes(101);
    expect(prisma.organizationMembership.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: {
          organizationId: 'org',
          role: 'MEMBER',
          status: 'ACTIVE',
          user: { onboardingCompleted: true },
        },
        cursor: { id: 'mem-99' },
        skip: 1,
      }),
    );
  });

  it('continues after a member publication failure and fails the sweep so BullMQ retries it', async () => {
    prisma.organization.findMany.mockResolvedValue([{ id: 'org' }]);
    prisma.organizationMembership.findMany.mockResolvedValue([
      { id: 'ma', userId: 'a' },
      { id: 'mb', userId: 'b' },
    ]);
    insights.enqueue.mockRejectedValueOnce(new Error('Redis'));
    await expect(
      scheduler.enqueueMembers(new Date('2026-12-21T06:00:00Z')),
    ).rejects.toThrow('1 weekly insights');
    expect(insights.enqueue).toHaveBeenCalledTimes(2);
  });
});
