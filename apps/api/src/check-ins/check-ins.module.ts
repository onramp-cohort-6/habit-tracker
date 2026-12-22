import { Module } from '@nestjs/common';
import { HabitAdjustmentsModule } from '../habit-adjustments/habit-adjustments.module';
import { HabitAdjustmentsService } from '../habit-adjustments/habit-adjustments.service';
import { CHECK_IN_CHANGED_HOOK } from './check-in-changed.hook';
import { CheckInsController } from './check-ins.controller';
import { CheckInsService } from './check-ins.service';

@Module({
  imports: [HabitAdjustmentsModule],
  controllers: [CheckInsController],
  providers: [
    CheckInsService,
    {
      provide: CHECK_IN_CHANGED_HOOK,
      useExisting: HabitAdjustmentsService,
    },
  ],
  exports: [CheckInsService],
})
export class CheckInsModule {}
