import { Controller, Get } from '@nestjs/common';
import type { User } from '@repo/db';
import type { AiJobStatusListResponse } from '@repo/contracts';
import { CurrentUser } from '../auth/decorators';
import { AiJobsService } from './ai-jobs.service';

@Controller('ai/jobs')
export class AiCoachingController {
  constructor(private readonly jobs: AiJobsService) {}

  @Get('status')
  status(@CurrentUser() caller: User): Promise<AiJobStatusListResponse> {
    return this.jobs.inFlight(caller);
  }
}
