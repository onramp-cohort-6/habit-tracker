import { HttpStatus, UnprocessableEntityException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { AiJob, User } from '@repo/db';
import type {
  OrganizationDashboardResponse,
  ProgramInsightPromptContext,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { AI_COACH_PROVIDER } from '../ai-coaching/ai-coach.provider';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';
import { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import { OrganizationDashboardService } from '../dashboard/organization-dashboard.service';
import {
  programInsightIdempotencyKey,
  ProgramInsightsService,
} from './program-insights.service';

describe('ProgramInsightsService', () => {
  let service: ProgramInsightsService;

  const NOW = new Date('2026-12-21T10:15:00.000Z');
  const organizationId = '22222222-2222-4222-8222-222222222222';
  const coach = {
    id: '11111111-1111-4111-8111-111111111111',
    organizationId,
    role: 'COACH',
    timezone: 'UTC',
  } as User;

  const prisma = {
    aiJob: { findFirst: jest.fn() },
    aiProgramInsight: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      createMany: jest.fn(),
    },
  };
  const jobs = { enqueue: jest.fn() };
  const registry = { register: jest.fn() };
  const dashboardService = { getOrganizationDashboard: jest.fn() };
  const provider = { generateProgramInsight: jest.fn() };
  const runInTenantContext = (
    _user: unknown,
    fn: (tx: typeof prisma) => unknown,
  ) => fn(prisma);

  const context: ProgramInsightPromptContext = {
    periodStart: '2026-11-22',
    periodEnd: '2026-12-21',
    activeMemberCount: 6,
    participationRate: 75,
    areaCompletionRates: { career: 40, health: 70, social: 55, learning: 60 },
    completionDelta: 5,
  };

  const visibleDashboard = {
    asOfDate: '2026-12-21',
    activeMembers: 6,
    participationRate: 75,
    suppressed: false,
    lifeAreas: [],
    trend: [],
    sharedWithYou: [],
  } as unknown as OrganizationDashboardResponse;

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.aiJob.findFirst.mockResolvedValue(null);
    dashboardService.getOrganizationDashboard.mockResolvedValue(
      visibleDashboard,
    );
    jobs.enqueue.mockResolvedValue({
      id: '33333333-3333-4333-8333-333333333333',
      jobType: 'PROGRAM_INSIGHT',
      status: 'QUEUED',
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProgramInsightsService,
        {
          provide: PrismaService,
          useValue: { ...prisma, withTenantContext: runInTenantContext },
        },
        { provide: AiJobsService, useValue: jobs },
        { provide: AiHandlerRegistry, useValue: registry },
        {
          provide: OrganizationDashboardService,
          useValue: dashboardService,
        },
        { provide: AI_COACH_PROVIDER, useValue: provider },
      ],
    }).compile();

    service = module.get(ProgramInsightsService);
    jest
      .spyOn(service as unknown as { now: () => Date }, 'now')
      .mockReturnValue(NOW);
  });

  it('registers the PROGRAM_INSIGHT handler when it is created', () => {
    expect(service).toBeDefined();
    expect(registry.register).toHaveBeenCalledWith(
      'PROGRAM_INSIGHT',
      expect.any(Function),
    );
  });

  it('uses one idempotency key per organisation per clock hour', () => {
    const key = programInsightIdempotencyKey(organizationId, NOW);
    expect(key).toBe(
      programInsightIdempotencyKey(
        organizationId,
        new Date('2026-12-21T10:59:59.999Z'),
      ),
    );
    expect(key).not.toBe(
      programInsightIdempotencyKey(
        organizationId,
        new Date('2026-12-21T11:00:00.000Z'),
      ),
    );
    expect(key).toMatch(/^[A-Za-z0-9_-]{1,200}$/);
  });

  it('queues an org-level job with the aggregate-only context', async () => {
    const result = await service.generate(coach);

    expect(jobs.enqueue).toHaveBeenCalledWith(
      'PROGRAM_INSIGHT',
      organizationId,
      null,
      expect.objectContaining({ activeMemberCount: 6 }),
      programInsightIdempotencyKey(organizationId, NOW),
    );
    expect(result.job.status).toBe('QUEUED');
  });

  it('rejects a second request in the same hour with 429', async () => {
    prisma.aiJob.findFirst.mockResolvedValue({
      status: 'SUCCEEDED',
      bullmqJobId: 'program-insight-key',
      payload: context,
    });

    await expect(service.generate(coach)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('refuses with 422 when the dashboard is suppressed (k < 5)', async () => {
    dashboardService.getOrganizationDashboard.mockResolvedValue({
      ...visibleDashboard,
      suppressed: true,
      lifeAreas: null,
      trend: null,
    });

    await expect(service.generate(coach)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it('stores the generated summary with its aggregate snapshot', async () => {
    provider.generateProgramInsight.mockResolvedValue({
      summaryMarkdown: '- one\n- two\n- three',
    });

    await service.handleJob({
      id: 'job-1',
      organizationId,
      payload: context,
    } as unknown as AiJob);

    expect(provider.generateProgramInsight).toHaveBeenCalledWith(context);
    expect(prisma.aiProgramInsight.createMany).toHaveBeenCalledWith({
      skipDuplicates: true,
      data: {
        organizationId,
        aiJobId: 'job-1',
        periodStart: new Date('2026-11-22T00:00:00.000Z'),
        periodEnd: new Date('2026-12-21T00:00:00.000Z'),
        activeMemberCount: 6,
        summaryMarkdown: '- one\n- two\n- three',
        aggregateSnapshot: context,
      },
    });
  });

  it('does not call the AI again when a redelivered job was already stored', async () => {
    prisma.aiProgramInsight.findFirst.mockResolvedValue({ id: 'insight-1' });

    await service.handleJob({
      id: 'job-1',
      organizationId,
      payload: context,
    } as unknown as AiJob);

    expect(prisma.aiProgramInsight.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { aiJobId: 'job-1', organizationId },
      }),
    );
    expect(provider.generateProgramInsight).not.toHaveBeenCalled();
    expect(prisma.aiProgramInsight.createMany).not.toHaveBeenCalled();
  });

  it("re-enqueues this hour's job when Redis missed it, with its saved payload", async () => {
    prisma.aiJob.findFirst.mockResolvedValue({
      status: 'QUEUED',
      bullmqJobId: null,
      payload: context,
    });

    await service.generate(coach);

    expect(jobs.enqueue).toHaveBeenCalledWith(
      'PROGRAM_INSIGHT',
      organizationId,
      null,
      context,
      programInsightIdempotencyKey(organizationId, NOW),
    );
    expect(dashboardService.getOrganizationDashboard).not.toHaveBeenCalled();
  });

  it('rejects a job payload that is not an aggregate context', async () => {
    await expect(
      service.handleJob({
        id: 'job-2',
        organizationId,
        payload: { ...context, memberName: 'Maya' },
      } as unknown as AiJob),
    ).rejects.toThrow();
    expect(provider.generateProgramInsight).not.toHaveBeenCalled();
  });

  it("lists the organisation's insights and the hourly limit", async () => {
    prisma.aiProgramInsight.findMany.mockResolvedValue([
      {
        id: 'insight-1',
        periodStart: new Date('2026-11-22T00:00:00.000Z'),
        periodEnd: new Date('2026-12-21T00:00:00.000Z'),
        activeMemberCount: 6,
        summaryMarkdown: '- a',
        createdAt: NOW,
      },
    ]);
    prisma.aiJob.findFirst.mockResolvedValue({
      id: 'job-1',
      jobType: 'PROGRAM_INSIGHT',
      status: 'SUCCEEDED',
      createdAt: NOW,
      lastError: null,
      idempotencyKey: programInsightIdempotencyKey(organizationId, NOW),
    });

    const result = await service.list(coach);

    expect(prisma.aiProgramInsight.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId } }),
    );
    expect(result.insights[0]).toMatchObject({
      periodStart: '2026-11-22',
      periodEnd: '2026-12-21',
    });
    expect(result.nextGenerationAt).toEqual(
      new Date('2026-12-21T11:00:00.000Z'),
    );
  });
});
