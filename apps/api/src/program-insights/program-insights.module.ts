import { Module } from '@nestjs/common';
import { AiCoachingModule } from '../ai-coaching/ai-coaching.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { ProgramInsightsController } from './program-insights.controller';
import { ProgramInsightsService } from './program-insights.service';

@Module({
  imports: [AiCoachingModule, DashboardModule],
  controllers: [ProgramInsightsController],
  providers: [ProgramInsightsService],
})
export class ProgramInsightsModule {}
