import { Controller, Get } from '@nestjs/common';
import type { User } from '@repo/db';
import type { MemberDashboardResponse } from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('member')
  @Roles('MEMBER')
  async getMemberDashboard(
    @CurrentUser() user: User,
  ): Promise<MemberDashboardResponse> {
    return this.dashboardService.getMemberDashboard(user);
  }
}
