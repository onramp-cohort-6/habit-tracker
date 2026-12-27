import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  membershipLeaveRequestSchema,
  workspaceSwitchRequestSchema,
  type MembershipLeaveRequest,
  type MembershipLeaveResponse,
  type MembershipListResponse,
  type UserResponse,
  type WorkspaceSwitchRequest,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard';
import { ZodValidationPipe } from '../common/pipes';
import { MembershipsService } from './memberships.service';

@Controller('memberships')
@Roles('MEMBER', 'COACH', 'ORG_ADMIN')
export class MembershipsController {
  constructor(private readonly membershipsService: MembershipsService) {}

  @Get()
  list(@CurrentUser() caller: User): Promise<MembershipListResponse> {
    return this.membershipsService.list(caller);
  }

  @Post('switch')
  @HttpCode(HttpStatus.OK)
  switchWorkspace(
    @CurrentUser() caller: User,
    @Req() request: AuthenticatedRequest,
    @Body(new ZodValidationPipe(workspaceSwitchRequestSchema))
    body: WorkspaceSwitchRequest,
  ): Promise<UserResponse> {
    return this.membershipsService.switchWorkspace(
      caller,
      request.sessionId,
      body.organizationId,
    );
  }

  @Post(':organizationId/leave')
  @HttpCode(HttpStatus.OK)
  leaveOrganization(
    @CurrentUser() caller: User,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body(new ZodValidationPipe(membershipLeaveRequestSchema))
    body: MembershipLeaveRequest,
  ): Promise<MembershipLeaveResponse> {
    return this.membershipsService.leaveOrganization(
      caller,
      organizationId,
      body,
    );
  }
}
