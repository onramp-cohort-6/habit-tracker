import { Processor, WorkerHost } from '@nestjs/bullmq';
import { PROGRAM_INSIGHT_SCHEDULE_QUEUE } from './program-insights.constants';
import { ProgramInsightsScheduler } from './program-insights.scheduler';

@Processor(PROGRAM_INSIGHT_SCHEDULE_QUEUE, {
  autorun: process.env.NODE_ENV !== 'test',
})
export class ProgramInsightsProcessor extends WorkerHost {
  constructor(private readonly scheduler: ProgramInsightsScheduler) {
    super();
  }

  async process(): Promise<void> {
    // A run delayed by downtime serves the current week, without backfilling.
    await this.scheduler.enqueueOrganizations(new Date());
  }
}
