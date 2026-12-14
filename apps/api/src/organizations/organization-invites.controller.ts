import { Body, Controller, Get, Post } from '@nestjs/common';
import type { User } from '@repo/db';
import {
  organizationInviteCreateRequestSchema,
  type OrganizationInviteCreateRequest,
  type OrganizationInviteCreateResponse,
  type OrganizationInviteListResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { OrganizationInvitesService } from './organization-invites.service';

@Controller('organizations/invites')
@Roles('ORG_ADMIN', 'COACH')
export class OrganizationInvitesController {
  constructor(private readonly invitesService: OrganizationInvitesService) {}

  @Post()
  async create(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(organizationInviteCreateRequestSchema))
    body: OrganizationInviteCreateRequest,
  ): Promise<OrganizationInviteCreateResponse> {
    return this.invitesService.create(user, body);
  }

  @Get()
  async list(
    @CurrentUser() user: User,
  ): Promise<OrganizationInviteListResponse> {
    return this.invitesService.list(user);
  }
}
