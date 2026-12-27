import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import type { User } from '@repo/db';
import type {
  CoachMemberDetailResponse,
  CoachMemberListResponse,
  CoachNeedsAttentionResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { CoachToolsService } from './coach-tools.service';

@Roles('COACH')
@Controller('coach')
export class CoachToolsController {
  constructor(private readonly coachTools: CoachToolsService) {}

  @Get('members')
  listMembers(@CurrentUser() coach: User): Promise<CoachMemberListResponse> {
    return this.coachTools.listMembers(coach);
  }

  @Get('needs-attention')
  needsAttention(
    @CurrentUser() coach: User,
  ): Promise<CoachNeedsAttentionResponse> {
    return this.coachTools.getNeedsAttention(coach);
  }

  @Get('members/:memberId')
  memberDetail(
    @CurrentUser() coach: User,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ): Promise<CoachMemberDetailResponse> {
    return this.coachTools.getMemberDetail(coach, memberId);
  }
}
