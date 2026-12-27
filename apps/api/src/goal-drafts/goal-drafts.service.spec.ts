import { NotFoundException } from '@nestjs/common';
import type { AiJob, User } from '@repo/db';
import type { AiCoachProvider } from '../ai-coaching/ai-coach.provider';
import type { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import type { AiJobsService } from '../ai-coaching/ai-jobs.service';
import type { PrismaService } from '../database/prisma.service';
import { GoalDraftsService } from './goal-drafts.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const COACH = '22222222-2222-4222-8222-222222222222';
const HEALTH_ID = '44444444-4444-4444-8444-444444444444';
const coach = { id: COACH, organizationId: ORG, role: 'COACH' } as User;

describe('GoalDraftsService', () => {
  const tx = {
    lifeArea: { findMany: jest.fn() },
    aiJob: { findFirst: jest.fn(), updateMany: jest.fn() },
  };
  const prisma = {
    withTenantContext: jest.fn((_c: unknown, fn: (t: typeof tx) => unknown) =>
      fn(tx),
    ),
  };
  const jobs = { enqueue: jest.fn() };
  const registry = { register: jest.fn() };
  const provider = { generateGoalDraftHabits: jest.fn() };

  let service: GoalDraftsService;

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.withTenantContext.mockImplementation(
      (_c: unknown, fn: (t: typeof tx) => unknown) => fn(tx),
    );
    service = new GoalDraftsService(
      prisma as unknown as PrismaService,
      jobs as unknown as AiJobsService,
      registry as unknown as AiHandlerRegistry,
      provider as unknown as AiCoachProvider,
    );
  });

  it('registers the GOAL_DRAFT_HABITS handler', () => {
    expect(registry.register).toHaveBeenCalledWith(
      'GOAL_DRAFT_HABITS',
      expect.any(Function),
    );
  });

  it('enqueues a GOAL_DRAFT_HABITS job scoped to the coach', async () => {
    tx.lifeArea.findMany.mockResolvedValue([{ key: 'health' }]);
    jobs.enqueue.mockResolvedValue({
      id: 'job-1',
      jobType: 'GOAL_DRAFT_HABITS',
      status: 'QUEUED',
      lastError: null,
    });

    const res = await service.createDraftJob(coach, {
      goalTitle: 'Run a 5k',
      habitCount: 3,
    });
    expect(res.job.status).toBe('QUEUED');
    expect(jobs.enqueue).toHaveBeenCalledWith(
      'GOAL_DRAFT_HABITS',
      ORG,
      COACH,
      expect.objectContaining({
        goalTitle: 'Run a 5k',
        habitCount: 3,
        availableLifeAreas: ['health'],
      }),
      expect.stringMatching(/^goal-draft-/),
    );
  });

  it('resolves lifeAreaIds and saves draft habits on AiJob.result', async () => {
    tx.aiJob.findFirst.mockResolvedValue({ result: null });
    tx.lifeArea.findMany.mockResolvedValue([{ id: HEALTH_ID, key: 'health' }]);
    provider.generateGoalDraftHabits.mockResolvedValue({
      habits: [
        {
          title: 'Jog 15 minutes',
          rationale: 'Builds aerobic base safely.',
          lifeAreaKey: 'health',
          frequency: { frequencyType: 'WEEKDAYS', frequencyConfig: {} },
        },
      ],
    });

    await service.handleJob({
      id: 'job-1',
      organizationId: ORG,
      userId: COACH,
      payload: {
        goalTitle: 'Run a 5k',
        goalDescription: null,
        habitCount: 2,
        availableLifeAreas: ['health'],
      },
    } as unknown as AiJob);

    expect(tx.aiJob.updateMany).toHaveBeenCalledWith({
      where: { id: 'job-1', organizationId: ORG },
      data: {
        result: [
          expect.objectContaining({
            title: 'Jog 15 minutes',
            lifeAreaId: HEALTH_ID,
            frequencyType: 'WEEKDAYS',
          }),
        ],
      },
    });
  });

  it('throws NotFoundException when polling a missing or foreign job', async () => {
    tx.aiJob.findFirst.mockResolvedValue(null);
    await expect(service.getDraftJob(coach, 'missing')).rejects.toThrow(
      NotFoundException,
    );
  });
});
