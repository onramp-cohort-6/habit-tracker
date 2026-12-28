import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { AiJob, User } from '@repo/db';
import {
  goalDraftHabitResponseSchema,
  goalDraftOutputSchema,
  goalDraftPromptContextSchema,
  type GoalDraftCreateRequest,
  type GoalDraftHabitResponse,
  type GoalDraftJobResponse,
} from '@repo/contracts';
import { jobTenantContext, PrismaService } from '../database/prisma.service';
import {
  AI_COACH_PROVIDER,
  type AiCoachProvider,
} from '../ai-coaching/ai-coach.provider';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';
import { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import { requireOrganizationId, toFrequency } from '../habits/habit-mapper';

@Injectable()
export class GoalDraftsService {
  private readonly logger = new Logger(GoalDraftsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: AiJobsService,
    registry: AiHandlerRegistry,
    @Inject(AI_COACH_PROVIDER) private readonly provider: AiCoachProvider,
  ) {
    registry.register('GOAL_DRAFT_HABITS', (job) => this.handleJob(job));
  }

  async createDraftJob(
    coach: User,
    input: GoalDraftCreateRequest,
  ): Promise<GoalDraftJobResponse> {
    const organizationId = requireOrganizationId(coach);
    const sharedAreas = await this.prisma.withTenantContext(coach, (tx) =>
      tx.lifeArea.findMany({
        where: {
          organizationId,
          userId: null,
          isArchived: false,
          key: { in: ['career', 'health', 'social', 'learning'] },
        },
        select: { key: true },
        orderBy: { sortOrder: 'asc' },
      }),
    );

    const availableLifeAreas = sharedAreas
      .map((a) => a.key)
      .filter(
        (key): key is 'career' | 'health' | 'social' | 'learning' =>
          key === 'career' ||
          key === 'health' ||
          key === 'social' ||
          key === 'learning',
      );

    const context = goalDraftPromptContextSchema.parse({
      goalTitle: input.goalTitle,
      goalDescription: input.goalDescription?.trim() || null,
      habitCount: input.habitCount,
      availableLifeAreas:
        availableLifeAreas.length > 0 ? availableLifeAreas : ['health'],
    });

    const idempotencyKey = `goal-draft-${organizationId}-${coach.id}-${randomUUID()}`;
    const job = await this.jobs.enqueue(
      'GOAL_DRAFT_HABITS',
      organizationId,
      coach.id,
      context,
      idempotencyKey,
    );

    this.logger.log(
      `Queued goal draft job ${job.id} for coach ${coach.id} in org ${organizationId}`,
    );

    return {
      job: {
        id: job.id,
        jobType: job.jobType,
        status: job.status,
        lastError: job.lastError,
      },
      habits: null,
    };
  }

  async getDraftJob(coach: User, jobId: string): Promise<GoalDraftJobResponse> {
    const organizationId = requireOrganizationId(coach);
    const job = await this.prisma.withTenantContext(coach, (tx) =>
      tx.aiJob.findFirst({
        where: {
          id: jobId,
          organizationId,
          userId: coach.id,
          jobType: 'GOAL_DRAFT_HABITS',
        },
      }),
    );
    if (!job) {
      throw new NotFoundException('Goal draft job not found');
    }

    let habits: GoalDraftHabitResponse[] | null = null;
    if (job.status === 'SUCCEEDED' && job.result) {
      const parsed = goalDraftHabitResponseSchema.array().safeParse(job.result);
      if (parsed.success) {
        habits = parsed.data;
      }
    }

    return {
      job: {
        id: job.id,
        jobType: job.jobType,
        status: job.status,
        lastError: job.lastError,
      },
      habits,
    };
  }

  async handleJob(job: AiJob): Promise<void> {
    if (!job.userId) {
      throw new Error('GOAL_DRAFT_HABITS job requires a coach userId');
    }
    const context = goalDraftPromptContextSchema.parse(job.payload);
    const tenant = jobTenantContext(job.organizationId, job.userId);

    const existing = await this.prisma.withTenantContext(tenant, (tx) =>
      tx.aiJob.findFirst({
        where: { id: job.id, organizationId: job.organizationId },
        select: { result: true },
      }),
    );
    if (existing?.result) {
      this.logger.log(`Goal draft job ${job.id} already has stored result`);
      return;
    }

    const raw = goalDraftOutputSchema.parse(
      await this.provider.generateGoalDraftHabits(context),
    );

    const areas = await this.prisma.withTenantContext(tenant, (tx) =>
      tx.lifeArea.findMany({
        where: {
          organizationId: job.organizationId,
          userId: null,
          isArchived: false,
        },
        select: { id: true, key: true },
        orderBy: { sortOrder: 'asc' },
      }),
    );
    const byKey = new Map(
      areas.filter((a) => a.key !== null).map((a) => [a.key!, a.id]),
    );
    const fallbackId = areas[0]?.id;
    if (!fallbackId) {
      throw new Error(
        `No active shared life areas in organization ${job.organizationId}`,
      );
    }

    const resolved: GoalDraftHabitResponse[] = raw.habits.map((item) => {
      const normalized = toFrequency(
        item.frequency.frequencyType,
        item.frequency.frequencyConfig ?? null,
      );
      return {
        title: item.title,
        rationale: item.rationale,
        lifeAreaKey: item.lifeAreaKey,
        lifeAreaId: byKey.get(item.lifeAreaKey) ?? fallbackId,
        ...normalized,
      };
    });

    await this.prisma.withTenantContext(tenant, (tx) =>
      tx.aiJob.updateMany({
        where: { id: job.id, organizationId: job.organizationId },
        data: { result: resolved },
      }),
    );
    this.logger.log(
      `Stored ${resolved.length} draft habit(s) for job ${job.id}`,
    );
  }
}
