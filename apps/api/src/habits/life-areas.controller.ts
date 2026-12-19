import { Controller, Get } from '@nestjs/common';
import type { User } from '@repo/db';
import type { LifeAreaListResponse } from '@repo/contracts';
import { CurrentUser } from '../auth/decorators';
import { HabitsService } from './habits.service';

@Controller('life-areas')
export class LifeAreasController {
  constructor(private readonly habitsService: HabitsService) {}

  @Get()
  async list(@CurrentUser() user: User): Promise<LifeAreaListResponse> {
    return this.habitsService.listLifeAreas(user);
  }
}
