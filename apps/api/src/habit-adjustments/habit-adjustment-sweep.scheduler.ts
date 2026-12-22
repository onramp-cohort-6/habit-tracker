import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import {
  HABIT_ADJUSTMENT_SWEEP_CRON,
  HABIT_ADJUSTMENT_SWEEP_JOB_ID,
  HABIT_ADJUSTMENT_SWEEP_JOB_NAME,
  HABIT_ADJUSTMENT_SWEEP_QUEUE,
} from './habit-adjustments.constants';

@Injectable()
export class HabitAdjustmentSweepScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(HabitAdjustmentSweepScheduler.name);

  constructor(
    @InjectQueue(HABIT_ADJUSTMENT_SWEEP_QUEUE)
    private readonly sweepQueue: Queue,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    try {
      await this.registerDailySweep();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      this.logger.warn(
        `Could not register daily habit adjustment sweep: ${message}`,
      );
    }
  }

  async registerDailySweep(): Promise<void> {
    await this.sweepQueue.upsertJobScheduler(
      HABIT_ADJUSTMENT_SWEEP_JOB_ID,
      { pattern: HABIT_ADJUSTMENT_SWEEP_CRON },
      { name: HABIT_ADJUSTMENT_SWEEP_JOB_NAME, data: {} },
    );
    this.logger.log(
      `Registered daily habit adjustment sweep (${HABIT_ADJUSTMENT_SWEEP_CRON})`,
    );
  }
}
