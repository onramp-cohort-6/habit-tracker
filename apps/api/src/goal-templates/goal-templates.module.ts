import { Module } from '@nestjs/common';
import { CoachGoalTemplatesController } from './coach-goal-templates.controller';
import { GoalTemplatesService } from './goal-templates.service';

@Module({
  controllers: [CoachGoalTemplatesController],
  providers: [GoalTemplatesService],
  exports: [GoalTemplatesService],
})
export class GoalTemplatesModule {}
