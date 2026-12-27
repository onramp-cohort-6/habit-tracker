import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AiJob, User } from '@repo/db';
import {
  programInsightPromptContextSchema,
  type ProgramInsightGenerateResponse,
  type ProgramInsightListResponse,
} from '@repo/contracts';
import { jobTenantContext, PrismaService } from '../database/prisma.service';
import {
  AI_COACH_PROVIDER,
  type AiCoachProvider,
} from '../ai-coaching/ai-coach.provider';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';
import { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import { OrganizationDashboardService } from '../dashboard/organization-dashboard.service';
import {
  fromDbDate,
  requireOrganizationId,
  toUtcMidnight,
} from '../habits/habit-mapper';
import { buildProgramInsightContext } from './program-insight-context';

const HOUR_MS = 60 * 60 * 1000;
/** Insights returned by GET, newest first. */
const HISTORY_LIMIT = 5;

/** One request per organisation (or coach roster) per clock hour: the hour is in the key. */
export function programInsightIdempotencyKey(
  organizationId: string,
  now: Date,
  coachId: string | null = null,
): string {
  const scope = coachId ? `${organizationId}-${coachId}` : organizationId;
  return `program-insight-${scope}-${Math.floor(now.getTime() / HOUR_MS)}`;
}

/** One scheduled request per organisation per UTC ISO week. */
export function programInsightWeeklyKey(
  organizationId: string,
  weekStartDate: string,
): string {
  return `program-insight-weekly-${organizationId}-${weekStartDate}`;
}

function nextHour(now: Date): Date {
  return new Date((Math.floor(now.getTime() / HOUR_MS) + 1) * HOUR_MS);
}

@Injectable()
export class ProgramInsightsService {
  private readonly logger = new Logger(ProgramInsightsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: AiJobsService,
    registry: AiHandlerRegistry,
    private readonly dashboard: OrganizationDashboardService,
    @Inject(AI_COACH_PROVIDER) private readonly provider: AiCoachProvider,
  ) {
    // In the constructor, so the handler exists before any worker starts (Docs/05)
    registry.register('PROGRAM_INSIGHT', (job) => this.handleJob(job));
  }

  protected now(): Date {
    return new Date();
  }

  async list(caller: User): Promise<ProgramInsightListResponse> {
    const organizationId = requireOrganizationId(caller);
    const coachId = caller.role === 'COACH' ? caller.id : null;
    const now = this.now();
    const hourKey = programInsightIdempotencyKey(organizationId, now, coachId);

    return this.prisma.withTenantContext(caller, async (tx) => {
      const insights = await tx.aiProgramInsight.findMany({
        where: { organizationId, coachId },
        orderBy: { createdAt: 'desc' },
        take: HISTORY_LIMIT,
      });
      const latestJob = await tx.aiJob.findFirst({
        where: { organizationId, jobType: 'PROGRAM_INSIGHT', userId: coachId },
        orderBy: { createdAt: 'desc' },
      });
      // Looked up by key: a scheduled job may be newer than this hour's request
      const requestedThisHour = await tx.aiJob.findFirst({
        where: { organizationId, idempotencyKey: hourKey },
        select: { id: true },
      });

      return {
        insights: insights.map((insight) => ({
          id: insight.id,
          periodStart: fromDbDate(insight.periodStart),
          periodEnd: fromDbDate(insight.periodEnd),
          activeMemberCount: insight.activeMemberCount,
          summaryMarkdown: insight.summaryMarkdown,
          createdAt: insight.createdAt,
        })),
        latestJob: latestJob && {
          id: latestJob.id,
          jobType: latestJob.jobType,
          status: latestJob.status,
          createdAt: latestJob.createdAt,
          lastError: latestJob.lastError,
        },
        nextGenerationAt: requestedThisHour ? nextHour(now) : null,
      };
    });
  }

  async generate(caller: User): Promise<ProgramInsightGenerateResponse> {
    const organizationId = requireOrganizationId(caller);
    const coachId = caller.role === 'COACH' ? caller.id : null;
    const now = this.now();
    const idempotencyKey = programInsightIdempotencyKey(
      organizationId,
      now,
      coachId,
    );

    const alreadyRequested = await this.prisma.withTenantContext(caller, (tx) =>
      tx.aiJob.findFirst({
        where: { organizationId, idempotencyKey },
        select: { status: true, bullmqJobId: true, payload: true },
      }),
    );
    if (
      alreadyRequested?.status === 'QUEUED' &&
      !alreadyRequested.bullmqJobId
    ) {
      // Redis was down when this hour's job was saved: enqueue the same
      // request again so AiJobsService repairs it (Docs/05).
      const job = await this.jobs.enqueue(
        'PROGRAM_INSIGHT',
        organizationId,
        coachId,
        alreadyRequested.payload,
        idempotencyKey,
      );
      return { job: { id: job.id, jobType: job.jobType, status: job.status } };
    }
    if (alreadyRequested) {
      const minutes = Math.ceil(
        (nextHour(now).getTime() - now.getTime()) / 60_000,
      );
      throw new HttpException(
        `A program insight was already requested this hour. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const context = buildProgramInsightContext(
      await this.dashboard.getOrganizationDashboard(caller),
    );
    if (!context) {
      throw new UnprocessableEntityException(
        'Not enough active members to keep an AI summary anonymous',
      );
    }

    // A concurrent request for the same hour gets the same job back, or a
    // 409 from AiJobsService if its numbers differ.
    const job = await this.jobs.enqueue(
      'PROGRAM_INSIGHT',
      organizationId,
      coachId,
      context,
      idempotencyKey,
    );
    this.logger.log(`Queued program insight ${job.id} for ${organizationId}`);
    return { job: { id: job.id, jobType: job.jobType, status: job.status } };
  }

  /**
   * Queues the week's scheduled insight. Returns false when there is nothing
   * to queue: already queued this week, or too few active members (k < 5).
   * Safe to run again, and separate from the manual button's hourly limit.
   */
  async enqueueWeekly(
    organizationId: string,
    weekStartDate: string,
  ): Promise<boolean> {
    const idempotencyKey = programInsightWeeklyKey(
      organizationId,
      weekStartDate,
    );
    const existing = await this.prisma.withTenantContext(
      jobTenantContext(organizationId),
      (tx) =>
        tx.aiJob.findFirst({
          where: { organizationId, idempotencyKey },
          select: { status: true, bullmqJobId: true, payload: true },
        }),
    );
    // Saved but never published (Redis was down): publish it with its saved
    // numbers, since AiJobsService rejects a reused key with different ones.
    const unpublished = existing?.status === 'QUEUED' && !existing.bullmqJobId;
    if (existing && !unpublished) return false;

    const payload = existing
      ? existing.payload
      : buildProgramInsightContext(
          await this.dashboard.getScheduledOrganizationDashboard(
            organizationId,
          ),
        );
    if (!payload) return false;

    await this.jobs.enqueue(
      'PROGRAM_INSIGHT',
      organizationId,
      null,
      payload,
      idempotencyKey,
    );
    return true;
  }

  /**
   * Runs on the ai-coaching worker. The payload holds aggregates only.
   * Idempotent: BullMQ may redeliver a job, and `aiJobId` is unique.
   */
  async handleJob(job: AiJob): Promise<void> {
    const context = programInsightPromptContextSchema.parse(job.payload);
    const tenant = jobTenantContext(job.organizationId, job.userId);
    const stored = await this.prisma.withTenantContext(tenant, (tx) =>
      tx.aiProgramInsight.findFirst({
        where: { aiJobId: job.id, organizationId: job.organizationId },
        select: { id: true },
      }),
    );
    if (stored) {
      this.logger.log(`Program insight for job ${job.id} already stored`);
      return;
    }

    const output = await this.provider.generateProgramInsight(context);
    // No transaction stays open while the model runs
    await this.prisma.withTenantContext(tenant, (tx) =>
      tx.aiProgramInsight.createMany({
        data: {
          organizationId: job.organizationId,
          coachId: job.userId,
          aiJobId: job.id,
          periodStart: toUtcMidnight(context.periodStart),
          periodEnd: toUtcMidnight(context.periodEnd),
          activeMemberCount: context.activeMemberCount,
          summaryMarkdown: output.summaryMarkdown,
          aggregateSnapshot: context,
        },
        // A concurrent redelivery that got here first wins
        skipDuplicates: true,
      }),
    );
    this.logger.log(`Stored program insight for job ${job.id}`);
  }
}
