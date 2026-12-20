import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  checkInsForDayRequestSchema,
  checkInUpsertRequestSchema,
  historyRequestSchema,
  isoDateStringSchema,
  type CheckInResponse,
  type CheckInsForDayRequest,
  type CheckInsForDayResponse,
  type CheckInUpsertRequest,
  type HistoryRequest,
  type HistoryResponse,
  type IsoDateString,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { CheckInsService } from './check-ins.service';

// Raw check-ins and history are member data: coaches and admins only see aggregates (Docs/02)
@Roles('MEMBER')
@Controller()
export class CheckInsController {
  constructor(private readonly checkInsService: CheckInsService) {}

  @Get('check-ins')
  async getForDay(
    @CurrentUser() user: User,
    @Query(new ZodValidationPipe(checkInsForDayRequestSchema))
    query: CheckInsForDayRequest,
  ): Promise<CheckInsForDayResponse> {
    return this.checkInsService.getCheckInsForDay(user, query);
  }

  @Put('habits/:id/check-ins/:date')
  async upsert(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('date', new ZodValidationPipe(isoDateStringSchema))
    date: IsoDateString,
    @Body(new ZodValidationPipe(checkInUpsertRequestSchema))
    body: CheckInUpsertRequest,
  ): Promise<CheckInResponse> {
    return this.checkInsService.upsertCheckIn(user, id, date, body);
  }

  @Get('history')
  async history(
    @CurrentUser() user: User,
    @Query(new ZodValidationPipe(historyRequestSchema))
    query: HistoryRequest,
  ): Promise<HistoryResponse> {
    return this.checkInsService.getHistory(user, query);
  }
}
