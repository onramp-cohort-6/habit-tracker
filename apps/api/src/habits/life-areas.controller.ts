import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { User } from '@repo/db';
import {
  lifeAreaArchiveRequestSchema,
  lifeAreaCreateRequestSchema,
  lifeAreaListRequestSchema,
  type LifeAreaArchiveRequest,
  type LifeAreaCreateRequest,
  type LifeAreaListRequest,
  type LifeAreaListResponse,
  type LifeAreaResponse,
} from '@repo/contracts';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { LifeAreasService } from './life-areas.service';

@Controller('life-areas')
export class LifeAreasController {
  constructor(private readonly lifeAreasService: LifeAreasService) {}

  @Get()
  async list(
    @CurrentUser() user: User,
    @Query(new ZodValidationPipe(lifeAreaListRequestSchema))
    query: LifeAreaListRequest,
  ): Promise<LifeAreaListResponse> {
    return this.lifeAreasService.list(user, query);
  }

  @Post()
  @Roles('MEMBER')
  async create(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(lifeAreaCreateRequestSchema))
    body: LifeAreaCreateRequest,
  ): Promise<LifeAreaResponse> {
    return this.lifeAreasService.create(user, body);
  }

  @Patch(':id/archive')
  @Roles('MEMBER')
  async archive(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(lifeAreaArchiveRequestSchema))
    body: LifeAreaArchiveRequest,
  ): Promise<LifeAreaResponse> {
    return this.lifeAreasService.setArchived(user, id, body);
  }
}
