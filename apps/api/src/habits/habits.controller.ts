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
  habitArchiveRequestSchema,
  habitCreateRequestSchema,
  habitListRequestSchema,
  habitUpdateRequestSchema,
  type HabitArchiveRequest,
  type HabitCreateRequest,
  type HabitListRequest,
  type HabitListResponse,
  type HabitResponse,
  type HabitUpdateRequest,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { HabitsService } from './habits.service';

// Raw habits are member data: coaches and admins only see aggregates (Docs/02)
@Roles('MEMBER')
@Controller('habits')
export class HabitsController {
  constructor(private readonly habitsService: HabitsService) {}

  @Get()
  async list(
    @CurrentUser() user: User,
    @Query(new ZodValidationPipe(habitListRequestSchema))
    query: HabitListRequest,
  ): Promise<HabitListResponse> {
    return this.habitsService.listHabits(user, query);
  }

  @Post()
  async create(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(habitCreateRequestSchema))
    body: HabitCreateRequest,
  ): Promise<HabitResponse> {
    return this.habitsService.create(user, body);
  }

  @Put(':id')
  async update(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(habitUpdateRequestSchema))
    body: HabitUpdateRequest,
  ): Promise<HabitResponse> {
    return this.habitsService.update(user, id, body);
  }

  @Patch(':id/archive')
  async archive(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(habitArchiveRequestSchema))
    body: HabitArchiveRequest,
  ): Promise<HabitResponse> {
    return this.habitsService.setArchived(user, id, body);
  }
}
