import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  goalDraftCreateRequestSchema,
  type GoalDraftCreateRequest,
  type GoalDraftJobResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { GoalDraftsService } from './goal-drafts.service';

@Roles('COACH')
@Controller('coach/goal-drafts')
export class CoachGoalDraftsController {
  constructor(private readonly drafts: GoalDraftsService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  create(
    @CurrentUser() coach: User,
    @Body(new ZodValidationPipe(goalDraftCreateRequestSchema))
    body: GoalDraftCreateRequest,
  ): Promise<GoalDraftJobResponse> {
    return this.drafts.createDraftJob(coach, body);
  }

  @Get(':jobId')
  get(
    @CurrentUser() coach: User,
    @Param('jobId', ParseUUIDPipe) jobId: string,
  ): Promise<GoalDraftJobResponse> {
    return this.drafts.getDraftJob(coach, jobId);
  }
}
