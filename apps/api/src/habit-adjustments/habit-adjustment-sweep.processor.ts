import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { HABIT_ADJUSTMENT_SWEEP_QUEUE } from './habit-adjustments.constants';
import { HabitAdjustmentsService } from './habit-adjustments.service';

@Processor(HABIT_ADJUSTMENT_SWEEP_QUEUE)
export class HabitAdjustmentSweepProcessor extends WorkerHost {
  private readonly logger = new Logger(HabitAdjustmentSweepProcessor.name);

  constructor(private readonly habitAdjustments: HabitAdjustmentsService) {
    super();
  }

  async process(_job: Job): Promise<void> {
    const result = await this.habitAdjustments.runDailySweep();
    this.logger.log(
      `Sweep complete: evaluated=${result.evaluatedCount}, enqueued=${result.enqueuedCount}`,
    );
  }
}
