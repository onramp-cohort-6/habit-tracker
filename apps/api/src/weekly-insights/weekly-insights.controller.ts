import { Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { User } from '@repo/db';
import type {
  WeeklyInsightGetResponse,
  WeeklyInsightRefreshResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { WeeklyInsightsService } from './weekly-insights.service';

@Roles('MEMBER')
@Controller('ai/weekly-insight')
export class WeeklyInsightsController {
  constructor(private readonly insights: WeeklyInsightsService) {}

  @Get()
  get(@CurrentUser() caller: User): Promise<WeeklyInsightGetResponse> {
    return this.insights.get(caller);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.ACCEPTED)
  refresh(@CurrentUser() caller: User): Promise<WeeklyInsightRefreshResponse> {
    return this.insights.refresh(caller);
  }
}
