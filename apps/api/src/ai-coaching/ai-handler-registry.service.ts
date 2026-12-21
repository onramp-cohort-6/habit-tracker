import { Injectable, Logger } from '@nestjs/common';
import type { AiJob } from '@repo/db';
import type { AiJobType } from '@repo/contracts';

export type AiJobHandler = (job: AiJob) => Promise<void>;

@Injectable()
export class AiHandlerRegistry {
  private readonly logger = new Logger(AiHandlerRegistry.name);
  private readonly handlers = new Map<AiJobType, AiJobHandler>();

  register(type: AiJobType, handler: AiJobHandler): void {
    if (this.handlers.has(type))
      throw new Error(`An AI handler is already registered for ${type}`);
    this.handlers.set(type, handler);
    this.logger.log(`Registered AI handler for ${type}`);
  }

  async handle(job: AiJob): Promise<void> {
    const handler = this.handlers.get(job.jobType);
    if (!handler)
      throw new Error(`No AI handler registered for ${job.jobType}`);
    await handler(job);
  }
}
