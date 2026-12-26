import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AiCoachingModule } from '../ai-coaching/ai-coaching.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { PROGRAM_INSIGHT_SCHEDULE_QUEUE } from './program-insights.constants';
import { ProgramInsightsController } from './program-insights.controller';
import { ProgramInsightsProcessor } from './program-insights.processor';
import { ProgramInsightsScheduler } from './program-insights.scheduler';
import { ProgramInsightsService } from './program-insights.service';

@Module({
  imports: [
    AiCoachingModule,
    DashboardModule,
    BullModule.registerQueue({ name: PROGRAM_INSIGHT_SCHEDULE_QUEUE }),
  ],
  controllers: [ProgramInsightsController],
  providers: [
    ProgramInsightsService,
    ProgramInsightsScheduler,
    ProgramInsightsProcessor,
  ],
})
export class ProgramInsightsModule {}
