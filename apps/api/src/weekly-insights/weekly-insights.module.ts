import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AiCoachingModule } from '../ai-coaching/ai-coaching.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { WeeklyInsightsService } from './weekly-insights.service';
import { WeeklyInsightsHandler } from './weekly-insights.handler';
import { WeeklyInsightsController } from './weekly-insights.controller';
import { WeeklyInsightsScheduler } from './weekly-insights.scheduler';
import { WeeklyInsightsProcessor } from './weekly-insights.processor';
import { WEEKLY_INSIGHT_SCHEDULE_QUEUE } from './weekly-insights.constants';

@Module({
  imports: [
    AiCoachingModule,
    DashboardModule,
    BullModule.registerQueue({ name: WEEKLY_INSIGHT_SCHEDULE_QUEUE }),
  ],
  controllers: [WeeklyInsightsController],
  providers: [
    WeeklyInsightsService,
    WeeklyInsightsHandler,
    WeeklyInsightsScheduler,
    WeeklyInsightsProcessor,
  ],
})
export class WeeklyInsightsModule {}
