import { Module } from '@nestjs/common';
import { AiCoachingModule } from '../ai-coaching/ai-coaching.module';
import { CoachGoalDraftsController } from './coach-goal-drafts.controller';
import { GoalDraftsService } from './goal-drafts.service';

@Module({
  imports: [AiCoachingModule],
  controllers: [CoachGoalDraftsController],
  providers: [GoalDraftsService],
  exports: [GoalDraftsService],
})
export class GoalDraftsModule {}
