import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { z } from 'zod';
import { isDeepStrictEqual } from 'node:util';
import { Prisma, type AiJob, type User } from '@repo/db';
import type {
  AiJobType,
  AiJobStatusListResponse,
  AiQueueJob,
} from '@repo/contracts';
import { jobTenantContext, PrismaService } from '../database/prisma.service';
import { AI_COACHING_QUEUE, AI_JOB_OPTIONS } from './ai-coaching.constants';

type NewAiJob = Pick<
  AiJob,
  'organizationId' | 'userId' | 'jobType' | 'idempotencyKey'
> & { payload: z.infer<ReturnType<typeof z.json>> };

@Injectable()
export class AiJobsService {
  private readonly logger = new Logger(AiJobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(AI_COACHING_QUEUE) private readonly queue: Queue<AiQueueJob>,
  ) {}

  /**
   * Saves the job row, inside the caller's transaction when `db` is given;
   * publish with enqueue after commit.
   */
  async reserve(
    type: AiJobType,
    organizationId: string,
    userId: string | null,
    payload: unknown,
    idempotencyKey: string,
    db?: Prisma.TransactionClient,
  ): Promise<AiJob> {
    // BullMQ custom IDs cannot contain ':' or consist only of digits.
    if (
      !/^[A-Za-z0-9_-]{1,200}$/.test(idempotencyKey) ||
      /^\d+$/.test(idempotencyKey)
    ) {
      throw new BadRequestException(
        'Use a nonnumeric idempotency key of 1–200 letters, digits, underscores or hyphens',
      );
    }
    if ((type === 'PROGRAM_INSIGHT') !== (userId === null)) {
      throw new BadRequestException(
        'Only program insights use an organization-level job without a user',
      );
    }
    const parsed = z.json().safeParse(payload);
    if (!parsed.success)
      throw new BadRequestException('AI job payload must be JSON');

    const job = {
      organizationId,
      userId,
      jobType: type,
      idempotencyKey,
      payload: parsed.data,
    };
    return db
      ? this.saveOnce(db, job)
      : this.prisma.withTenantContext(
          jobTenantContext(organizationId, userId),
          (tx) => this.saveOnce(tx, job),
        );
  }

  private async saveOnce(
    db: Prisma.TransactionClient,
    { payload, ...job }: NewAiJob,
  ): Promise<AiJob> {
    const { organizationId, userId, jobType, idempotencyKey } = job;
    // The database constraint arbitrates concurrent requests across API instances.
    await db.aiJob.createMany({
      data: { ...job, payload: payload === null ? Prisma.JsonNull : payload },
      skipDuplicates: true,
    });
    const record = await db.aiJob.findFirst({
      where: { organizationId, userId, idempotencyKey },
    });
    if (
      !record ||
      record.jobType !== jobType ||
      record.userId !== userId ||
      !isDeepStrictEqual(record.payload, payload)
    ) {
      throw new ConflictException(
        'This idempotency key is already used for a different AI job',
      );
    }
    return record;
  }

  async enqueue(
    type: AiJobType,
    organizationId: string,
    userId: string | null,
    payload: unknown,
    idempotencyKey: string,
  ): Promise<AiJob> {
    const record = await this.reserve(
      type,
      organizationId,
      userId,
      payload,
      idempotencyKey,
    );
    if (record.bullmqJobId || record.status !== 'QUEUED') return record;

    // A failed Redis write leaves the row QUEUED with no queue ID. Retrying the
    // same enqueue repairs that gap; concurrent Redis adds also share one ID.
    await this.queue.add(
      type,
      { aiJobId: record.id, organizationId },
      { ...AI_JOB_OPTIONS, jobId: idempotencyKey },
    );
    await this.prisma.withTenantContext(
      jobTenantContext(organizationId, userId),
      (tx) =>
        tx.aiJob.updateMany({
          where: { id: record.id, organizationId, bullmqJobId: null },
          data: { bullmqJobId: idempotencyKey },
        }),
    );
    this.logger.log(`Enqueued AI job ${record.id} (${type})`);
    return { ...record, bullmqJobId: idempotencyKey };
  }

  /** Explicit user retry; caller must serialize retries in its transaction. */
  async resetFailed(
    record: AiJob,
    db: Prisma.TransactionClient,
  ): Promise<void> {
    if (record.status !== 'FAILED')
      throw new ConflictException('Only failed jobs can be retried');
    const queued = await this.queue.getJob(record.idempotencyKey);
    if (queued) {
      if ((await queued.getState()) !== 'failed') {
        throw new ConflictException(
          'The worker is still finishing this job. Try again shortly.',
        );
      }
      await queued.remove();
    }
    // Removing Redis first is safe if the transaction rolls back: a later
    // explicit retry can repair a FAILED row with no Redis entry. After commit,
    // normal enqueue repairs an unpublished QUEUED reservation after a crash.
    await db.aiJob.updateMany({
      where: {
        id: record.id,
        organizationId: record.organizationId,
        userId: record.userId,
        status: 'FAILED',
      },
      data: {
        status: 'QUEUED',
        bullmqJobId: null,
        attempts: 0,
        lastError: null,
        processedAt: null,
      },
    });
  }

  async inFlight(caller: User): Promise<AiJobStatusListResponse> {
    const { organizationId } = caller;
    if (!organizationId)
      throw new ForbiddenException('An organization is required for AI jobs');
    const canSeeProgramJobs =
      caller.role === 'COACH' || caller.role === 'ORG_ADMIN';
    const jobs = await this.prisma.withTenantContext(caller, (tx) =>
      tx.aiJob.findMany({
        where: {
          organizationId,
          status: { in: ['QUEUED', 'PROCESSING'] },
          OR: [
            { userId: caller.id },
            ...(canSeeProgramJobs
              ? [{ userId: null, jobType: 'PROGRAM_INSIGHT' as const }]
              : []),
          ],
        },
        select: { id: true, jobType: true, status: true },
        orderBy: { createdAt: 'asc' },
      }),
    );
    return { jobs };
  }

  async start(
    id: string,
    organizationId: string,
    attempt: number,
  ): Promise<AiJob | null> {
    return this.prisma.withTenantContext(
      jobTenantContext(organizationId),
      async (tx) => {
        const record = await tx.aiJob.findFirst({
          where: { id, organizationId },
        });
        if (!record)
          throw new Error('AI job does not exist in this organization');
        if (record.status === 'SUCCEEDED' || record.status === 'FAILED')
          return null;
        const updated = await tx.aiJob.updateMany({
          where: {
            id,
            organizationId,
            status: { in: ['QUEUED', 'PROCESSING'] },
          },
          data: { status: 'PROCESSING', attempts: attempt, processedAt: null },
        });
        return updated.count
          ? {
              ...record,
              status: 'PROCESSING',
              attempts: attempt,
              processedAt: null,
            }
          : null;
      },
    );
  }

  async succeed(id: string, organizationId: string): Promise<void> {
    await this.prisma.withTenantContext(
      jobTenantContext(organizationId),
      (tx) =>
        tx.aiJob.updateMany({
          where: { id, organizationId, status: 'PROCESSING' },
          data: {
            status: 'SUCCEEDED',
            lastError: null,
            processedAt: new Date(),
          },
        }),
    );
  }

  async fail(
    id: string,
    organizationId: string,
    error: Error,
    final: boolean,
  ): Promise<void> {
    await this.prisma.withTenantContext(
      jobTenantContext(organizationId),
      (tx) =>
        tx.aiJob.updateMany({
          where: {
            id,
            organizationId,
            status: { in: ['QUEUED', 'PROCESSING'] },
          },
          data: {
            status: final ? 'FAILED' : 'QUEUED',
            lastError: error.message.slice(0, 2000),
            processedAt: final ? new Date() : null,
          },
        }),
    );
  }
}
