import type { Queue } from 'bullmq';
import { AI_JOB_OPTIONS } from '../ai-coaching/ai-coaching.constants';
import type { PrismaService } from '../database/prisma.service';
import { ProgramInsightsProcessor } from './program-insights.processor';
import { ProgramInsightsScheduler } from './program-insights.scheduler';
import type { ProgramInsightsService } from './program-insights.service';

describe('ProgramInsightsScheduler', () => {
  const prisma = { organization: { findMany: jest.fn() } };
  const insights = {
    enqueueWeekly: jest.fn<Promise<boolean>, [string, string]>(),
  };
  const queue = { upsertJobScheduler: jest.fn() };
  const scheduler = new ProgramInsightsScheduler(
    prisma as unknown as PrismaService,
    insights as unknown as ProgramInsightsService,
    queue as unknown as Queue,
  );
  const MONDAY = new Date('2026-12-21T06:00:00Z');

  beforeEach(() => {
    jest.resetAllMocks();
    insights.enqueueWeekly.mockResolvedValue(true);
  });

  it('upserts one repeatable Monday 06:00 UTC schedule', async () => {
    await scheduler.register();
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'program-insights-monday',
      { pattern: '0 0 6 * * 1', tz: 'UTC' },
      { name: 'program-insights-monday', data: {}, opts: AI_JOB_OPTIONS },
    );
  });

  it('does not register the schedule when bootstrapped in tests', async () => {
    await scheduler.onApplicationBootstrap();
    expect(queue.upsertJobScheduler).not.toHaveBeenCalled();
  });

  it('queues each approved organization once, for the current ISO week', async () => {
    prisma.organization.findMany.mockResolvedValue([
      { id: 'org1' },
      { id: 'org2' },
    ]);
    // Sunday still belongs to the week that started on Monday the 21st
    await scheduler.enqueueOrganizations(new Date('2026-12-27T23:59:59Z'));
    expect(prisma.organization.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.organization.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'ACTIVE', type: 'ORGANIZATION' },
        select: { id: true },
        take: 100,
      }),
    );
    expect(insights.enqueueWeekly.mock.calls).toEqual([
      ['org1', '2026-12-21'],
      ['org2', '2026-12-21'],
    ]);
  });

  it('pages through more than 100 organizations', async () => {
    prisma.organization.findMany
      .mockResolvedValueOnce(
        Array.from({ length: 100 }, (_, index) => ({ id: `org-${index}` })),
      )
      .mockResolvedValueOnce([{ id: 'org-100' }]);
    await scheduler.enqueueOrganizations(MONDAY);
    expect(insights.enqueueWeekly).toHaveBeenCalledTimes(101);
    expect(prisma.organization.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cursor: { id: 'org-99' }, skip: 1 }),
    );
  });

  it('continues after one organization fails, then throws so BullMQ retries', async () => {
    prisma.organization.findMany.mockResolvedValue([
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
    ]);
    insights.enqueueWeekly.mockRejectedValueOnce(new Error('Redis'));
    await expect(scheduler.enqueueOrganizations(MONDAY)).rejects.toThrow(
      'Could not queue 1 program insights',
    );
    expect(insights.enqueueWeekly.mock.calls.map(([id]) => id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('treats a skipped organization as success', async () => {
    prisma.organization.findMany.mockResolvedValue([{ id: 'small' }]);
    insights.enqueueWeekly.mockResolvedValue(false);
    await expect(
      scheduler.enqueueOrganizations(MONDAY),
    ).resolves.toBeUndefined();
  });

  it('runs the sweep from the queue processor', async () => {
    prisma.organization.findMany.mockResolvedValue([{ id: 'org' }]);
    await new ProgramInsightsProcessor(scheduler).process();
    expect(insights.enqueueWeekly).toHaveBeenCalledTimes(1);
  });
});
