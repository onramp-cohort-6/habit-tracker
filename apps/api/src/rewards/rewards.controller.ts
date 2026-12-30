import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { User } from '@repo/db';
import type { RewardsResponse, VoucherRequestResponse } from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { RewardsService } from './rewards.service';

@Controller('rewards')
@Roles('MEMBER')
export class RewardsController {
  constructor(private readonly rewards: RewardsService) {}

  @Get()
  async getRewards(@CurrentUser() user: User): Promise<RewardsResponse> {
    return this.rewards.getRewards(user);
  }

  @Post('vouchers/:id/request')
  async requestVoucher(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<VoucherRequestResponse> {
    return this.rewards.requestVoucher(user, id);
  }
}
