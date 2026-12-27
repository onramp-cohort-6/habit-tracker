import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  organizationInviteAcceptRequestSchema,
  organizationInviteCreateRequestSchema,
  type OrganizationInviteAcceptRequest,
  type OrganizationInviteAcceptResponse,
  type OrganizationInviteCreateRequest,
  type OrganizationInviteCreateResponse,
  type OrganizationInviteListResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard';
import { ZodValidationPipe } from '../common/pipes';
import { OrganizationInvitesService } from './organization-invites.service';

@Controller('organizations/invites')
export class OrganizationInvitesController {
  constructor(private readonly invitesService: OrganizationInvitesService) {}

  @Post()
  @Roles('ORG_ADMIN', 'COACH')
  async create(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(organizationInviteCreateRequestSchema))
    body: OrganizationInviteCreateRequest,
  ): Promise<OrganizationInviteCreateResponse> {
    return this.invitesService.create(user, body);
  }

  @Get()
  @Roles('ORG_ADMIN', 'COACH')
  async list(
    @CurrentUser() user: User,
  ): Promise<OrganizationInviteListResponse> {
    return this.invitesService.list(user);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @Roles('MEMBER', 'COACH', 'ORG_ADMIN')
  async accept(
    @CurrentUser() user: User,
    @Req() request: AuthenticatedRequest,
    @Body(new ZodValidationPipe(organizationInviteAcceptRequestSchema))
    body: OrganizationInviteAcceptRequest,
  ): Promise<OrganizationInviteAcceptResponse> {
    return this.invitesService.accept(user, request.sessionId, body);
  }
}
