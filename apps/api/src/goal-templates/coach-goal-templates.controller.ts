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
  goalTemplateAssignRequestSchema,
  goalTemplateCreateRequestSchema,
  goalTemplateUpdateRequestSchema,
  type GoalArchiveRequest,
  type GoalTemplateAssignRequest,
  type GoalTemplateAssignResponse,
  type GoalTemplateCreateRequest,
  type GoalTemplateListResponse,
  type GoalTemplateResponse,
  type GoalTemplateUpdateRequest,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { GoalTemplatesService } from './goal-templates.service';

@Roles('COACH')
@Controller('coach/goal-templates')
export class CoachGoalTemplatesController {
  constructor(private readonly templates: GoalTemplatesService) {}

  @Get()
  list(
    @CurrentUser() coach: User,
    @Query('archived') archived?: string,
  ): Promise<GoalTemplateListResponse> {
    return this.templates.list(coach, archived === 'true');
  }

  @Post()
  create(
    @CurrentUser() coach: User,
    @Body(new ZodValidationPipe(goalTemplateCreateRequestSchema))
    body: GoalTemplateCreateRequest,
  ): Promise<GoalTemplateResponse> {
    return this.templates.create(coach, body);
  }

  @Put(':id')
  update(
    @CurrentUser() coach: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(goalTemplateUpdateRequestSchema))
    body: GoalTemplateUpdateRequest,
  ): Promise<GoalTemplateResponse> {
    return this.templates.update(coach, id, body);
  }

  @Patch(':id/archive')
  archive(
    @CurrentUser() coach: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(goalArchiveRequestSchema))
    body: GoalArchiveRequest,
  ): Promise<GoalTemplateResponse> {
    return this.templates.setArchived(coach, id, body);
  }

  @Post(':id/assign')
  assign(
    @CurrentUser() coach: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(goalTemplateAssignRequestSchema))
    body: GoalTemplateAssignRequest,
  ): Promise<GoalTemplateAssignResponse> {
    return this.templates.assign(coach, id, body);
  }
}
