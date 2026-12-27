import { Module } from '@nestjs/common';
import { AiCoachingModule } from '../ai-coaching/ai-coaching.module';
import { GoalsController } from './goals.controller';
import { CoachGoalsController } from './coach-goals.controller';
import { GoalsService } from './goals.service';

@Module({
  imports: [AiCoachingModule],
  controllers: [GoalsController, CoachGoalsController],
  providers: [GoalsService],
  exports: [GoalsService],
})
export class GoalsModule {}
