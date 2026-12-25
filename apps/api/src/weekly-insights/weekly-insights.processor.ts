import { Processor, WorkerHost } from '@nestjs/bullmq';
import { WEEKLY_INSIGHT_SCHEDULE_QUEUE } from './weekly-insights.constants';
import { WeeklyInsightsScheduler } from './weekly-insights.scheduler';

@Processor(WEEKLY_INSIGHT_SCHEDULE_QUEUE, {
  autorun: process.env.NODE_ENV !== 'test',
})
export class WeeklyInsightsProcessor extends WorkerHost {
  constructor(private readonly scheduler: WeeklyInsightsScheduler) {
    super();
  }

  async process(): Promise<void> {
    // A run delayed by downtime serves the current week, without backfilling.
    await this.scheduler.enqueueMembers(new Date());
  }
}
