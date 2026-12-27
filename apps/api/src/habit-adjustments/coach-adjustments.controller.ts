import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { User } from '@repo/db';
import type {
  HabitAdjustmentAcceptResponse,
  HabitAdjustmentListResponse,
  HabitAdjustmentResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { HabitAdjustmentsService } from './habit-adjustments.service';

@Roles('COACH')
@Controller('coach/adjustments')
export class CoachAdjustmentsController {
  constructor(private readonly habitAdjustments: HabitAdjustmentsService) {}

  @Get()
  listPending(
    @CurrentUser() coach: User,
    @Query('memberId') memberId?: string,
  ): Promise<HabitAdjustmentListResponse> {
    return this.habitAdjustments.listPendingForCoach(
      coach,
      memberId || undefined,
    );
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  approve(
    @CurrentUser() coach: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<HabitAdjustmentAcceptResponse> {
    return this.habitAdjustments.approveForCoach(coach, id);
  }

  @Post(':id/dismiss')
  @HttpCode(HttpStatus.OK)
  dismiss(
    @CurrentUser() coach: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<HabitAdjustmentResponse> {
    return this.habitAdjustments.dismissForCoach(coach, id);
  }
}
