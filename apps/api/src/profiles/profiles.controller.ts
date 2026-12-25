import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
} from '@nestjs/common';
import {
  onboardingCompleteRequestSchema,
  profileUpdateRequestSchema,
  type OnboardingCompleteRequest,
  type ProfileResponse,
  type ProfileUpdateRequest,
  type ProfileUpdateResponse,
} from '@repo/contracts';
import type { User } from '@repo/db';
import { CurrentUser } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { ProfilesService } from './profiles.service';

@Controller('profile')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get()
  get(@CurrentUser() caller: User): Promise<ProfileResponse> {
    return this.profiles.get(caller);
  }

  @Put()
  update(
    @CurrentUser() caller: User,
    @Body(new ZodValidationPipe(profileUpdateRequestSchema))
    body: ProfileUpdateRequest,
  ): Promise<ProfileUpdateResponse> {
    return this.profiles.update(caller, body);
  }

  @Post('onboarding')
  @HttpCode(HttpStatus.OK)
  completeOnboarding(
    @CurrentUser() caller: User,
    @Body(new ZodValidationPipe(onboardingCompleteRequestSchema))
    body: OnboardingCompleteRequest,
  ): Promise<ProfileUpdateResponse> {
    return this.profiles.completeOnboarding(caller, body);
  }
}
