import { Module } from '@nestjs/common';
import { HabitsController } from './habits.controller';
import { HabitsService } from './habits.service';
import { LifeAreasController } from './life-areas.controller';

@Module({
  controllers: [LifeAreasController, HabitsController],
  providers: [HabitsService],
  exports: [HabitsService],
})
export class HabitsModule {}
