import { Module } from '@nestjs/common';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { OrganizationDashboardController } from './organization-dashboard.controller';
import { OrganizationDashboardService } from './organization-dashboard.service';

@Module({
  controllers: [DashboardController, OrganizationDashboardController],
  providers: [DashboardService, OrganizationDashboardService],
  exports: [DashboardService, OrganizationDashboardService],
})
export class DashboardModule {}
