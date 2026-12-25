import { Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { User } from '@repo/db';
import type {
  ProgramInsightGenerateResponse,
  ProgramInsightListResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ProgramInsightsService } from './program-insights.service';

/** AI Program Insights: aggregate-only AI summaries for coaches and admins. */
@Controller('ai/program-insights')
@Roles('ORG_ADMIN', 'COACH')
export class ProgramInsightsController {
  constructor(private readonly programInsights: ProgramInsightsService) {}

  @Get()
  list(@CurrentUser() user: User): Promise<ProgramInsightListResponse> {
    return this.programInsights.list(user);
  }

  /** Queues a generation job: 429 within the same hour, 422 when k < 5. */
  @Post('generate')
  @HttpCode(HttpStatus.ACCEPTED)
  generate(@CurrentUser() user: User): Promise<ProgramInsightGenerateResponse> {
    return this.programInsights.generate(user);
  }
}
