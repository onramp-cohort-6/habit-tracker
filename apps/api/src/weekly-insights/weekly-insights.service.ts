import {
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  weeklyInsightPromptContextSchema,
  type WeeklyInsightGetResponse,
  type WeeklyInsightRefreshResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';
import {
  fromDbDate,
  requireOrganizationId,
  toUtcMidnight,
} from '../habits/habit-mapper';
import { weeklyInsightKey, weeklyInsightWeek } from './weekly-insight-week';

@Injectable()
export class WeeklyInsightsService {
  private readonly logger = new Logger(WeeklyInsightsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: AiJobsService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  async get(caller: User): Promise<WeeklyInsightGetResponse> {
    const organizationId = requireOrganizationId(caller);
    const weekStartDate = weeklyInsightWeek(this.now());
    return this.prisma.withTenantContext(caller, async (tx) => {
      const insight = await tx.aiWeeklyInsight.findFirst({
        where: {
          organizationId,
          userId: caller.id,
          weekStartDate: { lte: toUtcMidnight(weekStartDate) },
        },
        orderBy: { weekStartDate: 'desc' },
      });
      const latestJob = await tx.aiJob.findFirst({
        where: {
          organizationId,
          userId: caller.id,
          jobType: 'WEEKLY_INSIGHT',
          idempotencyKey: weeklyInsightKey(
            organizationId,
            caller.id,
            weekStartDate,
          ),
        },
        select: { id: true, jobType: true, status: true },
      });
      const snapshot =
        insight &&
        weeklyInsightPromptContextSchema.parse(insight.metricsSnapshot);
      return {
        weekStartDate,
        insight:
          insight && snapshot
            ? {
                id: insight.id,
                weekStartDate: fromDbDate(insight.weekStartDate),
                weakestLifeArea: snapshot.weakestLifeArea,
                summaryParagraph: insight.summaryParagraph,
                metricsSnapshot: snapshot,
                createdAt: insight.createdAt,
              }
            : null,
        latestJob,
      };
    });
  }

  async enqueue(organizationId: string, userId: string, weekStartDate: string) {
    return this.jobs.enqueue(
      'WEEKLY_INSIGHT',
      organizationId,
      userId,
      { weekStartDate },
      weeklyInsightKey(organizationId, userId, weekStartDate),
    );
  }

  async refresh(caller: User): Promise<WeeklyInsightRefreshResponse> {
    const organizationId = requireOrganizationId(caller);
    if (!caller.onboardingCompleted)
      throw new UnprocessableEntityException(
        'Complete onboarding before generating a weekly insight',
      );
    const weekStartDate = weeklyInsightWeek(this.now());
    const key = weeklyInsightKey(organizationId, caller.id, weekStartDate);
    try {
      await this.prisma.withTenantContext(caller, async (tx) => {
        // Serialize concurrent explicit retries; no provider runs in this lock.
        await tx.organizationMembership.updateMany({
          where: { userId: caller.id, organizationId, status: 'ACTIVE' },
          data: { updatedAt: this.now() },
        });
        const existing = await tx.aiJob.findFirst({
          where: {
            organizationId,
            userId: caller.id,
            jobType: 'WEEKLY_INSIGHT',
            idempotencyKey: key,
          },
        });
        if (existing?.status === 'FAILED')
          await this.jobs.resetFailed(existing, tx);
      });
      const job = await this.enqueue(organizationId, caller.id, weekStartDate);
      this.logger.log(`Requested weekly insight ${job.id}`);
      return { job: { id: job.id, jobType: job.jobType, status: job.status } };
    } catch (cause) {
      if (cause instanceof ConflictException) throw cause;
      this.logger.error('Could not publish weekly insight');
      throw new ServiceUnavailableException(
        'Could not queue your weekly insight. Please try again.',
        { cause },
      );
    }
  }
}
