import {
  ConflictException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { User } from '@repo/db';
import type { PrismaService } from '../database/prisma.service';
import type { AiJobsService } from '../ai-coaching/ai-jobs.service';
import type { HabitsService } from '../habits/habits.service';
import { RecommendationsService } from './recommendations.service';
import { recommendationRefreshKey } from './recommendation-context';

const NOW = new Date('2026-12-25T12:04:00Z');
const user = {
  id: '11111111-1111-4111-8111-111111111111',
  organizationId: '22222222-2222-4222-8222-222222222222',
  role: 'MEMBER',
  onboardingCompleted: true,
} as User;
const scope = { organizationId: user.organizationId!, userId: user.id };
const row = {
  id: '33333333-3333-4333-8333-333333333333',
  ...scope,
  lifeAreaId: '44444444-4444-4444-8444-444444444444',
  aiJobId: null,
  profileTriggerHash: 'a'.repeat(64),
  title: 'Read for five minutes',
  rationale: 'A small step toward your reading goal.',
  suggestedFrequencyType: 'X_PER_WEEK',
  suggestedFrequencyConfig: { target: 3 },
  status: 'PENDING',
  acceptedHabitId: null,
  createdAt: NOW,
  updatedAt: NOW,
};
const job = {
  id: '55555555-5555-4555-8555-555555555555',
  ...scope,
  jobType: 'RECOMMENDATIONS',
  payload: { triggerHash: row.profileTriggerHash },
  idempotencyKey: recommendationRefreshKey(scope.organizationId, user.id, NOW),
  status: 'QUEUED',
  bullmqJobId: null,
};

class TestService extends RecommendationsService {
  protected override now() {
    return NOW;
  }
}

describe('RecommendationsService', () => {
  const prisma = {
    organizationMembership: { updateMany: jest.fn() },
    userProfile: { findFirst: jest.fn() },
    lifeArea: { findMany: jest.fn() },
    aiJob: { findFirst: jest.fn() },
    aiRecommendation: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    withTenantContext: jest.fn(),
  };
  const jobs = { reserve: jest.fn(), enqueue: jest.fn() };
  const habits = { createHabit: jest.fn() };
  let service: TestService;

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.withTenantContext.mockImplementation(
      (_user: User, fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    prisma.organizationMembership.updateMany.mockResolvedValue({ count: 1 });
    prisma.aiRecommendation.findFirst.mockResolvedValue({ ...row });
    prisma.aiRecommendation.updateMany.mockResolvedValue({ count: 1 });
    prisma.aiRecommendation.update.mockResolvedValue({
      ...row,
      status: 'ACCEPTED',
      acceptedHabitId: 'habit-id',
    });
    habits.createHabit.mockResolvedValue({ id: 'habit-id' });
    service = new TestService(
      prisma as unknown as PrismaService,
      jobs as unknown as AiJobsService,
      habits as unknown as HabitsService,
    );
  });

  it('accepts once through HabitsService inside the same transaction; the second accept is 409', async () => {
    prisma.aiRecommendation.findFirst
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce({ ...row, status: 'ACCEPTED' });
    const result = await service.accept(user, row.id);
    expect(result.recommendation).toMatchObject({
      status: 'ACCEPTED',
      acceptedHabitId: 'habit-id',
    });
    expect(habits.createHabit).toHaveBeenCalledWith(prisma, {
      ...scope,
      lifeAreaId: row.lifeAreaId,
      title: row.title,
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: 3 },
    });
    expect(prisma.aiRecommendation.update).toHaveBeenCalledWith({
      where: { id: row.id, ...scope },
      data: { acceptedHabitId: 'habit-id' },
    });
    await expect(service.accept(user, row.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(habits.createHabit).toHaveBeenCalledTimes(1);
  });

  it.each(['ACCEPTED', 'DISMISSED', 'SUPERSEDED'])(
    'cannot accept a %s recommendation',
    async (status) => {
      prisma.aiRecommendation.findFirst.mockResolvedValue({ ...row, status });
      await expect(service.accept(user, row.id)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(habits.createHabit).not.toHaveBeenCalled();
    },
  );

  it('returns 409 without creating a habit if another request wins the claim', async () => {
    prisma.aiRecommendation.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.accept(user, row.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(habits.createHabit).not.toHaveBeenCalled();
  });

  it('does not finalize acceptance when habit creation fails', async () => {
    habits.createHabit.mockRejectedValue(new Error('Cannot create habit'));
    await expect(service.accept(user, row.id)).rejects.toThrow(
      'Cannot create habit',
    );
    expect(prisma.aiRecommendation.update).not.toHaveBeenCalled();
  });

  it('returns 404 for recommendations outside the caller scope', async () => {
    prisma.aiRecommendation.findFirst.mockResolvedValue(null);
    await expect(service.accept(user, row.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.dismiss(user, row.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.aiRecommendation.findFirst).toHaveBeenCalledWith({
      where: { id: row.id, ...scope },
    });
  });

  it('dismisses only pending suggestions and records the dismissal time', async () => {
    expect(await service.dismiss(user, row.id)).toMatchObject({
      status: 'DISMISSED',
      updatedAt: NOW,
    });
    expect(prisma.aiRecommendation.updateMany).toHaveBeenCalledWith({
      where: { id: row.id, ...scope, status: 'PENDING' },
      data: { status: 'DISMISSED', updatedAt: NOW },
    });
    prisma.aiRecommendation.findFirst.mockResolvedValue({
      ...row,
      status: 'DISMISSED',
    });
    await expect(service.dismiss(user, row.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('lists pending rows grouped by visible areas, with optional area filtering and latest job status', async () => {
    const area = { id: row.lifeAreaId };
    prisma.lifeArea.findMany.mockResolvedValue([area]);
    prisma.aiRecommendation.findMany.mockResolvedValue([row]);
    prisma.aiJob.findFirst
      .mockResolvedValueOnce({ ...job, status: 'SUCCEEDED' })
      .mockResolvedValueOnce(null);
    const result = await service.list(user, { lifeAreaId: area.id });
    expect(result.groups[0]?.recommendations).toHaveLength(1);
    expect(result.latestJob?.status).toBe('SUCCEEDED');
    expect(result.nextRefreshAt).toBeNull();
    expect(prisma.lifeArea.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: scope.organizationId,
          isArchived: false,
          OR: [{ userId: null }, { userId: user.id }],
          id: area.id,
        },
      }),
    );
    expect(prisma.aiRecommendation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ...scope, status: 'PENDING', lifeAreaId: { in: [area.id] } },
      }),
    );
  });

  it('reserves a manual refresh transactionally and publishes the saved hash after commit', async () => {
    prisma.aiJob.findFirst.mockResolvedValue(null);
    prisma.userProfile.findFirst.mockResolvedValue({
      triggerHash: row.profileTriggerHash,
    });
    jobs.reserve.mockResolvedValue(job);
    jobs.enqueue.mockResolvedValue(job);
    const result = await service.refresh(user);
    expect(result).toMatchObject({
      job: { id: job.id },
      nextRefreshAt: new Date('2026-12-25T12:10:00Z'),
    });
    expect(jobs.reserve).toHaveBeenCalledWith(
      'RECOMMENDATIONS',
      scope.organizationId,
      user.id,
      job.payload,
      job.idempotencyKey,
      prisma,
    );
    expect(jobs.enqueue).toHaveBeenCalledWith(
      'RECOMMENDATIONS',
      scope.organizationId,
      user.id,
      job.payload,
      job.idempotencyKey,
    );
  });

  it('rate limits a published request in the same bucket', async () => {
    prisma.aiJob.findFirst.mockResolvedValue({
      ...job,
      bullmqJobId: job.idempotencyKey,
    });
    try {
      await service.refresh(user);
      throw new Error('Expected rate limit');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    }
    expect(jobs.reserve).not.toHaveBeenCalled();
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('repairs a reservation that failed to publish without consuming a second refresh', async () => {
    prisma.aiJob.findFirst.mockResolvedValue(job);
    jobs.enqueue.mockResolvedValue(job);
    await service.refresh(user);
    expect(jobs.reserve).not.toHaveBeenCalled();
    expect(jobs.enqueue).toHaveBeenCalledWith(
      'RECOMMENDATIONS',
      scope.organizationId,
      user.id,
      job.payload,
      job.idempotencyKey,
    );
  });

  it('returns a retryable 503 when Redis publication fails', async () => {
    prisma.aiJob.findFirst.mockResolvedValue(job);
    jobs.enqueue.mockRejectedValue(new Error('Redis down'));
    await expect(service.refresh(user)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
