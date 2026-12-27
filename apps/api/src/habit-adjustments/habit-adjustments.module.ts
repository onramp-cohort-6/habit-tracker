import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AiCoachingModule } from '../ai-coaching/ai-coaching.module';
import { HabitsModule } from '../habits/habits.module';
import { HABIT_ADJUSTMENT_SWEEP_QUEUE } from './habit-adjustments.constants';
import { CoachAdjustmentsController } from './coach-adjustments.controller';
import { HabitAdjustmentsController } from './habit-adjustments.controller';
import { HabitAdjustmentsService } from './habit-adjustments.service';
import { HabitAdjustmentSweepScheduler } from './habit-adjustment-sweep.scheduler';
import { HabitAdjustmentSweepProcessor } from './habit-adjustment-sweep.processor';

@Module({
  imports: [
    AiCoachingModule,
    HabitsModule,
    BullModule.registerQueue({ name: HABIT_ADJUSTMENT_SWEEP_QUEUE }),
  ],
  controllers: [HabitAdjustmentsController, CoachAdjustmentsController],
  providers: [
    HabitAdjustmentsService,
    HabitAdjustmentSweepScheduler,
    HabitAdjustmentSweepProcessor,
  ],
  exports: [HabitAdjustmentsService],
})
export class HabitAdjustmentsModule {}
