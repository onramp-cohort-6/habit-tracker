import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { aiQueueJobSchema, type AiQueueJob } from '@repo/contracts';
import { AI_COACHING_QUEUE, AI_JOB_OPTIONS } from './ai-coaching.constants';
import { AiJobsService } from './ai-jobs.service';
import { AiHandlerRegistry } from './ai-handler-registry.service';

@Processor(AI_COACHING_QUEUE)
export class AiCoachingProcessor extends WorkerHost {
  private readonly logger = new Logger(AiCoachingProcessor.name);

  constructor(
    private readonly jobs: AiJobsService,
    private readonly registry: AiHandlerRegistry,
  ) {
    super();
  }

  async process(job: Job<AiQueueJob>): Promise<void> {
    const { aiJobId, organizationId } = aiQueueJobSchema.parse(job.data);
    const record = await this.jobs.start(
      aiJobId,
      organizationId,
      job.attemptsMade + 1,
    );
    if (!record) return;
    try {
      await this.registry.handle(record);
      await this.jobs.succeed(aiJobId, organizationId);
    } catch (cause) {
      const error =
        cause instanceof Error ? cause : new Error('AI handler failed');
      const final =
        job.attemptsMade + 1 >= (job.opts.attempts ?? AI_JOB_OPTIONS.attempts);
      await this.jobs.fail(aiJobId, organizationId, error, final);
      this.logger.warn(
        `AI job ${aiJobId} failed on attempt ${job.attemptsMade + 1}`,
      );
      throw error;
    }
  }

  // Also covers terminal worker failures, such as exhausted stalled-job recovery.
  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<AiQueueJob> | undefined,
    error: Error,
  ): Promise<void> {
    if (!job) return;
    try {
      if ((await job.getState()) !== 'failed') return;
      const { aiJobId, organizationId } = aiQueueJobSchema.parse(job.data);
      await this.jobs.fail(aiJobId, organizationId, error, true);
    } catch {
      this.logger.error('Could not reconcile a failed AI queue job');
    }
  }
}
