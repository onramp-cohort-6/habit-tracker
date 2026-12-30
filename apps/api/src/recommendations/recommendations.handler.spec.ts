import { Prisma, type AiJob, type User, type UserProfile } from '@repo/db';
import type { RecommendationSet } from '@repo/contracts';
import type { PrismaService } from '../database/prisma.service';
import type { NotifierService } from '../notifications/notifier.service';
import type { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import type { AiCoachProvider } from '../ai-coaching/ai-coach.provider';
import { RecommendationsHandler } from './recommendations.handler';

const NOW = new Date('2026-12-25T12:04:00Z');
const user = {
  id: '11111111-1111-4111-8111-111111111111',
  organizationId: '22222222-2222-4222-8222-222222222222',
  role: 'MEMBER',
} as User;
const scope = { organizationId: user.organizationId!, userId: user.id };
const profile = {
  ...scope,
  dateOfBirth: new Date('1996-06-15'),
  jobTitle: 'Designer',
  goals: ['Read more'],
  stressLevel: 4,
  sleepHours: new Prisma.Decimal(6.5),
  triggerHash: 'a'.repeat(64),
  bio: 'Private bio',
  phoneNumber: 'Private phone',
} as UserProfile;
const job: AiJob = {
  id: '33333333-3333-4333-8333-333333333333',
  ...scope,
  payload: { triggerHash: 'a'.repeat(64) },
  result: null,
  jobType: 'RECOMMENDATIONS',
  idempotencyKey: 'test-recommendations',
  bullmqJobId: null,
  status: 'PROCESSING',
  attempts: 1,
  lastError: null,
  createdAt: NOW,
  updatedAt: NOW,
  processedAt: null,
};
const keys = ['career', 'health', 'social', 'learning'] as const;
const output = {
  recommendations: Object.fromEntries(
    keys.map((key) => [
      key,
      [0, 1, 2].map((i) => ({
        title: `${key} suggestion ${i}`,
        rationale: 'Start small.',
        frequency: { frequencyType: 'DAILY', frequencyConfig: {} },
      })),
    ]),
  ),
} as RecommendationSet;

class TestHandler extends RecommendationsHandler {
  protected override now() {
    return NOW;
  }
}

describe('RecommendationsHandler', () => {
  const notifier = { notify: jest.fn() };
  const prisma = {
    organizationMembership: { findFirst: jest.fn(), updateMany: jest.fn() },
    userProfile: { findFirst: jest.fn() },
    habit: { findMany: jest.fn() },
    lifeArea: { findMany: jest.fn() },
    aiRecommendation: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
      createMany: jest.fn(),
    },
    withTenantContext: jest.fn(),
  };
  const registry = { register: jest.fn() };
  const provider = { generateRecommendations: jest.fn() };
  let handler: TestHandler;
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.withTenantContext.mockImplementation(
      (_user: User, fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    prisma.organizationMembership.findFirst.mockResolvedValue({
      organizationId: user.organizationId,
      role: user.role,
      user,
    });
    prisma.organizationMembership.updateMany.mockResolvedValue({ count: 1 });
    prisma.userProfile.findFirst.mockResolvedValue(profile);
    prisma.aiRecommendation.findFirst.mockResolvedValue(null);
    prisma.habit.findMany.mockResolvedValue([{ title: 'Existing habit' }]);
    prisma.aiRecommendation.findMany.mockResolvedValue([
      { title: 'Previously dismissed habit' },
    ]);
    prisma.lifeArea.findMany.mockResolvedValue(
      keys.map((key) => ({ id: `${key}-id`, key })),
    );
    provider.generateRecommendations.mockResolvedValue(structuredClone(output));
    handler = new TestHandler(
      prisma as unknown as PrismaService,
      registry as unknown as AiHandlerRegistry,
      provider as unknown as AiCoachProvider,
      notifier as unknown as NotifierService,
    );
  });

  it('feeds active and recently dismissed titles into the next prompt, without contact details or raw DOB', async () => {
    await handler.handle(job);
    expect(provider.generateRecommendations).toHaveBeenCalledWith({
      profile: {
        age: 30,
        jobTitle: 'Designer',
        goals: ['Read more'],
        stressLevel: 4,
        sleepHours: 6.5,
      },
      activeHabitTitles: ['Existing habit'],
      dismissedTitles: ['Previously dismissed habit'],
    });
    expect(prisma.aiRecommendation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          ...scope,
          status: 'DISMISSED',
          updatedAt: { gte: new Date('2026-11-25T12:04:00Z') },
        },
      }),
    );
  });

  it('supersedes pending rows and stores a durable batch with the profile hash and J1 frequency', async () => {
    await handler.handle(job);
    expect(prisma.aiRecommendation.updateMany).toHaveBeenCalledWith({
      where: { ...scope, status: 'PENDING' },
      data: { status: 'SUPERSEDED' },
    });
    expect(notifier.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'IDEAS_READY',
        title: '12 new ideas are ready',
      }),
    );
    const [args] = prisma.aiRecommendation.createMany.mock.calls[0]! as [
      Prisma.AiRecommendationCreateManyArgs,
    ];
    const data = args.data as Prisma.AiRecommendationCreateManyInput[];
    expect(data).toHaveLength(12);
    expect(data[0]).toMatchObject({
      ...scope,
      aiJobId: job.id,
      profileTriggerHash: profile.triggerHash,
      lifeAreaId: 'career-id',
      suggestedFrequencyType: 'DAILY',
      suggestedFrequencyConfig: Prisma.DbNull,
    });
  });

  it('does not call the provider or duplicate a previously stored batch on retry', async () => {
    prisma.aiRecommendation.findFirst.mockResolvedValue({ id: 'stored' });
    await handler.handle(job);
    expect(provider.generateRecommendations).not.toHaveBeenCalled();
    expect(prisma.aiRecommendation.createMany).not.toHaveBeenCalled();
  });

  it('skips a hash already stale before the model call', async () => {
    prisma.userProfile.findFirst.mockResolvedValue({
      ...profile,
      triggerHash: 'b'.repeat(64),
    });
    await handler.handle(job);
    expect(provider.generateRecommendations).not.toHaveBeenCalled();
  });

  it('discards output when the profile changes while generation is running', async () => {
    prisma.userProfile.findFirst
      .mockResolvedValueOnce(profile)
      .mockResolvedValueOnce({ ...profile, triggerHash: 'b'.repeat(64) });
    await handler.handle(job);
    expect(provider.generateRecommendations).toHaveBeenCalledTimes(1);
    expect(prisma.aiRecommendation.updateMany).not.toHaveBeenCalled();
    expect(prisma.aiRecommendation.createMany).not.toHaveBeenCalled();
  });

  it('does not replace a newer batch after a slow manual refresh', async () => {
    prisma.aiRecommendation.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'newer' });
    await handler.handle(job);
    expect(prisma.aiRecommendation.updateMany).not.toHaveBeenCalled();
    expect(prisma.aiRecommendation.createMany).not.toHaveBeenCalled();
  });

  it('retries rather than superseding valid suggestions with duplicate or dismissed titles', async () => {
    const invalid = structuredClone(output);
    invalid.recommendations.career[0]!.title = '  Previously DISMISSED habit  ';
    provider.generateRecommendations.mockResolvedValue(invalid);
    await expect(handler.handle(job)).rejects.toThrow(
      'repeat an active, dismissed, or duplicate title',
    );
    expect(prisma.aiRecommendation.updateMany).not.toHaveBeenCalled();
  });

  it('rechecks exclusions after generation, catching a dismissal committed during the model call', async () => {
    prisma.aiRecommendation.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ title: 'career suggestion 0' }]);
    await expect(handler.handle(job)).rejects.toThrow(
      'repeat an active, dismissed, or duplicate title',
    );
    expect(prisma.aiRecommendation.updateMany).not.toHaveBeenCalled();
  });

  it('rejects malformed output before changing any pending suggestions', async () => {
    provider.generateRecommendations.mockResolvedValue({
      recommendations: { career: [] },
    });
    await expect(handler.handle(job)).rejects.toThrow();
    expect(prisma.aiRecommendation.updateMany).not.toHaveBeenCalled();
  });

  it('rejects an organization-level recommendation job and skips non-members', async () => {
    await expect(handler.handle({ ...job, userId: null })).rejects.toThrow(
      'requires a userId',
    );
    prisma.organizationMembership.findFirst.mockResolvedValue({
      organizationId: user.organizationId,
      role: 'COACH',
      user,
    });
    await handler.handle(job);
    expect(provider.generateRecommendations).not.toHaveBeenCalled();
  });
});
