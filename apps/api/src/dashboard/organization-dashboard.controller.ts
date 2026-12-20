import { Controller, Get } from '@nestjs/common';
import type { User } from '@repo/db';
import type { OrganizationDashboardResponse } from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { OrganizationDashboardService } from './organization-dashboard.service';

@Controller('dashboard')
export class OrganizationDashboardController {
  constructor(
    private readonly organizationDashboardService: OrganizationDashboardService,
  ) {}

  /** Anonymised aggregates for the caller's own organisation. */
  @Get('organization')
  @Roles('ORG_ADMIN', 'COACH')
  async getOrganizationDashboard(
    @CurrentUser() user: User,
  ): Promise<OrganizationDashboardResponse> {
    return this.organizationDashboardService.getOrganizationDashboard(user);
  }
}
