import { Module } from '@nestjs/common';
import { AiCoachingModule } from '../ai-coaching/ai-coaching.module';
import { HabitsModule } from '../habits/habits.module';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsService } from './recommendations.service';
import { RecommendationsHandler } from './recommendations.handler';

@Module({
  imports: [AiCoachingModule, HabitsModule],
  controllers: [RecommendationsController],
  providers: [RecommendationsService, RecommendationsHandler],
})
export class RecommendationsModule {}
