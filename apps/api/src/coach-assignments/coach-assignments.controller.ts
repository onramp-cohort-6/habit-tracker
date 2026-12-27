import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  coachAssignmentCreateRequestSchema,
  type CoachAssignmentCreateRequest,
  type CoachAssignmentListResponse,
  type CoachAssignmentResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { CoachAssignmentsService } from './coach-assignments.service';

@Controller('coach-assignments')
export class CoachAssignmentsController {
  constructor(private readonly assignments: CoachAssignmentsService) {}

  @Get()
  @Roles('ORG_ADMIN', 'COACH', 'MEMBER')
  list(@CurrentUser() caller: User): Promise<CoachAssignmentListResponse> {
    return this.assignments.list(caller);
  }

  @Post()
  @Roles('ORG_ADMIN')
  assign(
    @CurrentUser() caller: User,
    @Body(new ZodValidationPipe(coachAssignmentCreateRequestSchema))
    body: CoachAssignmentCreateRequest,
  ): Promise<CoachAssignmentResponse> {
    return this.assignments.assign(caller, body);
  }

  @Delete(':coachId/:memberId')
  @Roles('ORG_ADMIN')
  unassign(
    @CurrentUser() caller: User,
    @Param('coachId', ParseUUIDPipe) coachId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ): Promise<{ success: boolean }> {
    return this.assignments.unassign(caller, coachId, memberId);
  }
}
