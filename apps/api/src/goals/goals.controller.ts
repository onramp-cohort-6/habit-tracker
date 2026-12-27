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
  goalArchiveRequestSchema,
  goalCreateRequestSchema,
  goalListRequestSchema,
  goalUpdateRequestSchema,
  type GoalArchiveRequest,
  type GoalCreateRequest,
  type GoalListRequest,
  type GoalListResponse,
  type GoalMutationResponse,
  type GoalUpdateRequest,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { GoalsService } from './goals.service';

@Controller('goals')
@Roles('MEMBER')
export class GoalsController {
  constructor(private readonly goals: GoalsService) {}

  @Get()
  list(
    @CurrentUser() caller: User,
    @Query(new ZodValidationPipe(goalListRequestSchema)) query: GoalListRequest,
  ): Promise<GoalListResponse> {
    return this.goals.listForMember(caller, query);
  }

  @Post()
  create(
    @CurrentUser() caller: User,
    @Body(new ZodValidationPipe(goalCreateRequestSchema))
    body: GoalCreateRequest,
  ): Promise<GoalMutationResponse> {
    return this.goals.createForMember(caller, body);
  }

  @Put(':id')
  update(
    @CurrentUser() caller: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(goalUpdateRequestSchema))
    body: GoalUpdateRequest,
  ): Promise<GoalMutationResponse> {
    return this.goals.updateForMember(caller, id, body);
  }

  @Patch(':id/archive')
  archive(
    @CurrentUser() caller: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(goalArchiveRequestSchema))
    body: GoalArchiveRequest,
  ): Promise<GoalMutationResponse> {
    return this.goals.setArchivedForMember(caller, id, body);
  }
}
