import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  coachGoalCreateRequestSchema,
  goalArchiveRequestSchema,
  goalListRequestSchema,
  goalUpdateRequestSchema,
  habitCreateRequestSchema,
  type CoachGoalCreateRequest,
  type GoalArchiveRequest,
  type GoalListRequest,
  type GoalListResponse,
  type GoalMutationResponse,
  type GoalUpdateRequest,
  type HabitCreateRequest,
  type HabitResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { GoalsService } from './goals.service';

@Controller('coach/members/:memberId/goals')
@Roles('COACH')
export class CoachGoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Get()
  list(
    @CurrentUser() coach: User,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Query(new ZodValidationPipe(goalListRequestSchema)) query: GoalListRequest,
  ): Promise<GoalListResponse> {
    return this.goals.listForCoach(coach, memberId, query);
  }

  @Post()
  create(
    @CurrentUser() coach: User,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body(new ZodValidationPipe(coachGoalCreateRequestSchema))
    body: CoachGoalCreateRequest,
  ): Promise<GoalMutationResponse> {
    return this.goals.createForCoach(coach, memberId, body);
  }

  @Put(':goalId')
  update(
    @CurrentUser() coach: User,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body(new ZodValidationPipe(goalUpdateRequestSchema))
    body: GoalUpdateRequest,
  ): Promise<GoalMutationResponse> {
    return this.goals.updateForCoach(coach, memberId, goalId, body);
  }

  @Patch(':goalId/archive')
  archive(
    @CurrentUser() coach: User,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body(new ZodValidationPipe(goalArchiveRequestSchema))
    body: GoalArchiveRequest,
  ): Promise<GoalMutationResponse> {
    return this.goals.setArchivedForCoach(coach, memberId, goalId, body);
  }

  @Post(':goalId/habits')
  addHabit(
    @CurrentUser() coach: User,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body(new ZodValidationPipe(habitCreateRequestSchema))
    body: HabitCreateRequest,
  ): Promise<HabitResponse> {
    return this.goals.addHabitForCoach(coach, memberId, goalId, body);
  }
}
