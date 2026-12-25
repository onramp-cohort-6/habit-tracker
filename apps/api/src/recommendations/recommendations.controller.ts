import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  recommendationListRequestSchema,
  type RecommendationListRequest,
  type RecommendationListResponse,
  type RecommendationRefreshResponse,
  type RecommendationAcceptResponse,
  type AiRecommendationResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { RecommendationsService } from './recommendations.service';

@Roles('MEMBER')
@Controller('ai/recommendations')
export class RecommendationsController {
  constructor(private readonly recommendations: RecommendationsService) {}
  @Get()
  list(
    @CurrentUser() caller: User,
    @Query(new ZodValidationPipe(recommendationListRequestSchema))
    query: RecommendationListRequest,
  ): Promise<RecommendationListResponse> {
    return this.recommendations.list(caller, query);
  }
  @Post('refresh')
  @HttpCode(HttpStatus.ACCEPTED)
  refresh(@CurrentUser() caller: User): Promise<RecommendationRefreshResponse> {
    return this.recommendations.refresh(caller);
  }
  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentUser() caller: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RecommendationAcceptResponse> {
    return this.recommendations.accept(caller, id);
  }
  @Post(':id/dismiss')
  @HttpCode(HttpStatus.OK)
  dismiss(
    @CurrentUser() caller: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AiRecommendationResponse> {
    return this.recommendations.dismiss(caller, id);
  }
}
