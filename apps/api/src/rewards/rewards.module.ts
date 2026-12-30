import { Module } from '@nestjs/common';
import { OrganizationVouchersController } from './organization-vouchers.controller';
import { OrganizationVouchersService } from './organization-vouchers.service';
import { PointsService } from './points.service';
import { RewardsController } from './rewards.controller';
import { RewardsService } from './rewards.service';

@Module({
  controllers: [RewardsController, OrganizationVouchersController],
  providers: [PointsService, RewardsService, OrganizationVouchersService],
  exports: [PointsService],
})
export class RewardsModule {}
