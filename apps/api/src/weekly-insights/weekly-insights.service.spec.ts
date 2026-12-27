import {
  ConflictException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { User } from '@repo/db';
import { WeeklyInsightsService } from './weekly-insights.service';
import { PrismaService } from '../database/prisma.service';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';

describe('WeeklyInsightsService', () => {
  const caller = {
    id: 'user',
    organizationId: 'org',
    onboardingCompleted: true,
  } as User;
  const prisma = {
    organizationMembership: { updateMany: jest.fn() },
    aiWeeklyInsight: { findFirst: jest.fn() },
    aiJob: { findFirst: jest.fn() },
    withTenantContext: jest.fn(),
  };
  const jobs = { enqueue: jest.fn(), resetFailed: jest.fn() };
  const job = { id: 'job', jobType: 'WEEKLY_INSIGHT', status: 'SUCCEEDED' };
  let service: WeeklyInsightsService;
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.withTenantContext.mockImplementation(
      (_user, fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
    );
    jobs.enqueue.mockResolvedValue(job);
    service = new WeeklyInsightsService(
      prisma as unknown as PrismaService,
      jobs as unknown as AiJobsService,
    );
    jest
      .spyOn(service as unknown as { now(): Date }, 'now')
      .mockReturnValue(new Date('2026-12-20T22:00:00Z'));
  });

  it('reuses the same logical job for repeated refreshes in the ISO week', async () => {
    await expect(service.refresh(caller)).resolves.toEqual({ job });
    await expect(service.refresh(caller)).resolves.toEqual({ job });
    expect(jobs.enqueue.mock.calls).toEqual(
      Array(2).fill([
        'WEEKLY_INSIGHT',
        'org',
        'user',
        { weekStartDate: '2026-12-14' },
        'weekly-insight-org-user-2026-12-14',
      ]),
    );
    expect(jobs.resetFailed).not.toHaveBeenCalled();
  });

  it('explicitly retries a failed job under the owner lock', async () => {
    const failed = { ...job, status: 'FAILED' };
    prisma.aiJob.findFirst.mockResolvedValue(failed);
    await service.refresh(caller);
    expect(prisma.organizationMembership.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user', organizationId: 'org', status: 'ACTIVE' },
      data: { updatedAt: new Date('2026-12-20T22:00:00Z') },
    });
    expect(jobs.resetFailed).toHaveBeenCalledWith(failed, prisma);
  });

  it('rejects incomplete onboarding without enqueueing', async () => {
    await expect(
      service.refresh({ ...caller, onboardingCompleted: false }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('scopes current-or-latest results and this week’s job to the caller', async () => {
    prisma.aiWeeklyInsight.findFirst.mockResolvedValue(null);
    prisma.aiJob.findFirst.mockResolvedValue(null);
    await expect(service.get(caller)).resolves.toEqual({
      weekStartDate: '2026-12-14',
      insight: null,
      latestJob: null,
    });
    expect(prisma.aiWeeklyInsight.findFirst).toHaveBeenCalledWith({
      where: {
        organizationId: 'org',
        userId: 'user',
        weekStartDate: { lte: new Date('2026-12-14T00:00:00Z') },
      },
      orderBy: { weekStartDate: 'desc' },
    });
    expect(prisma.aiJob.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: 'org',
          userId: 'user',
          jobType: 'WEEKLY_INSIGHT',
          idempotencyKey: 'weekly-insight-org-user-2026-12-14',
        },
      }),
    );
  });

  it('surfaces publication failures and preserves worker conflicts', async () => {
    jobs.enqueue.mockRejectedValue(new Error('Redis unavailable'));
    await expect(service.refresh(caller)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    prisma.aiJob.findFirst.mockResolvedValue({ status: 'FAILED' });
    jobs.resetFailed.mockRejectedValue(
      new ConflictException('Still finishing'),
    );
    await expect(service.refresh(caller)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
