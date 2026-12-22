import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import type { User } from '@repo/db';
import type {
  HabitAdjustmentAcceptResponse,
  HabitAdjustmentListResponse,
  HabitAdjustmentResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { HabitAdjustmentsService } from './habit-adjustments.service';

// Adjustments belong strictly to the owning member.
@Roles('MEMBER')
@Controller('ai/adjustments')
export class HabitAdjustmentsController {
  constructor(private readonly habitAdjustments: HabitAdjustmentsService) {}

  @Get()
  listPending(@CurrentUser() user: User): Promise<HabitAdjustmentListResponse> {
    return this.habitAdjustments.listPending(user);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<HabitAdjustmentAcceptResponse> {
    return this.habitAdjustments.accept(user, id);
  }

  @Post(':id/dismiss')
  @HttpCode(HttpStatus.OK)
  dismiss(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<HabitAdjustmentResponse> {
    return this.habitAdjustments.dismiss(user, id);
  }
}
