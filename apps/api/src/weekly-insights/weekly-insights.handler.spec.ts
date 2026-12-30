import type { AiJob } from '@repo/db';
import { WeeklyInsightsHandler } from './weekly-insights.handler';
import { PrismaService } from '../database/prisma.service';
import type { NotifierService } from '../notifications/notifier.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import { StubAiCoachProvider } from '../ai-coaching/stub-ai-coach.provider';

describe('WeeklyInsightsHandler', () => {
  const notifier = { notify: jest.fn() };
  const owner = {
    id: 'user',
    organizationId: 'org',
    timezone: 'Pacific/Honolulu',
  };
  const membership = {
    organizationId: 'org',
    role: 'MEMBER' as const,
    user: owner,
  };
  const prisma = {
    organizationMembership: {
      findFirst: jest.fn<Promise<typeof membership | null>, [unknown]>(),
    },
    aiWeeklyInsight: {
      findFirst: jest.fn(),
      createMany: jest.fn<Promise<{ count: number }>, [unknown]>(),
    },
    lifeArea: { findFirst: jest.fn() },
    withTenantContext: jest.fn(),
  };
  const dashboard = { getMemberAnalytics: jest.fn() };
  const registry = { register: jest.fn() };
  const provider = new StubAiCoachProvider();
  const job: AiJob = {
    id: 'job',
    organizationId: 'org',
    userId: 'user',
    jobType: 'WEEKLY_INSIGHT',
    payload: { weekStartDate: '2026-12-14' },
    result: null,
    createdAt: new Date('2026-12-21T03:00:00Z'),
    updatedAt: new Date('2026-12-21T03:00:00Z'),
    processedAt: null,
    idempotencyKey: 'weekly-key',
    bullmqJobId: 'weekly-key',
    status: 'PROCESSING',
    attempts: 1,
    lastError: null,
  };
  let handler: WeeklyInsightsHandler;

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    prisma.organizationMembership.findFirst.mockResolvedValue(membership);
    prisma.aiWeeklyInsight.findFirst.mockResolvedValue(null);
    prisma.lifeArea.findFirst.mockResolvedValue({ id: 'area' });
    prisma.withTenantContext.mockImplementation(
      (_user, fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
    );
    dashboard.getMemberAnalytics.mockResolvedValue({
      today: '2026-12-20',
      lifeAreaRows: [
        {
          id: 'area',
          key: 'social',
          name: 'Social',
          colorHex: '#000000',
          sortOrder: 0,
        },
      ],
      analyticsHabits: [],
      analyticsCheckIns: [],
    });
    prisma.aiWeeklyInsight.createMany.mockResolvedValue({ count: 1 });
    handler = new WeeklyInsightsHandler(
      prisma as unknown as PrismaService,
      dashboard as unknown as DashboardService,
      registry as unknown as AiHandlerRegistry,
      provider,
      notifier as unknown as NotifierService,
    );
  });

  it('registers the handler and persists the provider result with its exact numeric snapshot', async () => {
    expect(registry.register).toHaveBeenCalledWith(
      'WEEKLY_INSIGHT',
      expect.any(Function),
    );
    await handler.handle(job);
    expect(dashboard.getMemberAnalytics).toHaveBeenCalledWith(
      { ...owner, organizationId: 'org', role: 'MEMBER' },
      '2026-12-20',
    );
    expect(notifier.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'WEEKLY_INSIGHT',
        userId: 'user',
        eventKey: '2026-12-14',
      }),
    );
    expect(prisma.aiWeeklyInsight.createMany.mock.lastCall?.[0]).toMatchObject({
      data: {
        organizationId: 'org',
        userId: 'user',
        weakestLifeAreaId: 'area',
        weekStartDate: new Date('2026-12-14T00:00:00Z'),
        metricsSnapshot: {
          periodEnd: '2026-12-20',
          weakestLifeArea: 'social',
        },
      },
      skipDuplicates: true,
    });
    expect(prisma.aiWeeklyInsight.findFirst).toHaveBeenCalledWith({
      where: {
        organizationId: 'org',
        userId: 'user',
        weekStartDate: new Date('2026-12-14T00:00:00Z'),
      },
      select: { id: true },
    });
  });

  it('skips provider work on redelivery once this week is stored', async () => {
    prisma.aiWeeklyInsight.findFirst.mockResolvedValue({ id: 'stored' });
    const generate = jest.spyOn(provider, 'generateWeeklyInsight');
    await handler.handle(job);
    expect(generate).not.toHaveBeenCalled();
    expect(prisma.aiWeeklyInsight.createMany).not.toHaveBeenCalled();
  });

  it('rejects a model that changes the computed weakest area', async () => {
    jest.spyOn(provider, 'generateWeeklyInsight').mockResolvedValue({
      weakestLifeArea: 'career',
      summaryParagraph: 'Career is at zero percent. Take one small step.',
    });
    await expect(handler.handle(job)).rejects.toThrow(
      'changed the computed weakest area',
    );
    expect(prisma.aiWeeklyInsight.createMany).not.toHaveBeenCalled();
  });

  it('does not generate for an ineligible owner', async () => {
    prisma.organizationMembership.findFirst.mockResolvedValue(null);
    await handler.handle(job);
    expect(dashboard.getMemberAnalytics).not.toHaveBeenCalled();
    expect(
      prisma.organizationMembership.findFirst.mock.lastCall?.[0],
    ).toMatchObject({
      where: {
        userId: 'user',
        organizationId: 'org',
        role: 'MEMBER',
        status: 'ACTIVE',
        organization: { status: 'ACTIVE' },
        user: { onboardingCompleted: true },
      },
    });
  });

  it('rejects malformed weekly payloads and missing owners', async () => {
    await expect(handler.handle({ ...job, userId: null })).rejects.toThrow(
      'userId',
    );
    await expect(
      handler.handle({ ...job, payload: { weekStartDate: '2026-12-15' } }),
    ).rejects.toThrow('ISO Monday');
  });
});
