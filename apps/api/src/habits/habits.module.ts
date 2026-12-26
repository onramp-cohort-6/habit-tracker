import { Module } from '@nestjs/common';
import { HabitsController } from './habits.controller';
import { HabitsService } from './habits.service';
import { LifeAreasController } from './life-areas.controller';
import { LifeAreasService } from './life-areas.service';

@Module({
  controllers: [LifeAreasController, HabitsController],
  providers: [HabitsService, LifeAreasService],
  exports: [HabitsService],
})
export class HabitsModule {}
