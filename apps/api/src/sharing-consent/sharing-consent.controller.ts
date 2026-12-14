import { Body, Controller, Get, Put } from '@nestjs/common';
import type { User } from '@repo/db';
import {
  sharingConsentUpdateRequestSchema,
  type SharingConsentResponse,
  type SharingConsentUpdateRequest,
} from '@repo/contracts';
import { CurrentUser } from '../auth/decorators';
import { ZodValidationPipe } from '../common/pipes';
import { SharingConsentService } from './sharing-consent.service';

@Controller('profile/sharing-consent')
export class SharingConsentController {
  constructor(private readonly sharingConsentService: SharingConsentService) {}

  @Get()
  async get(@CurrentUser() user: User): Promise<SharingConsentResponse> {
    return this.sharingConsentService.get(user);
  }

  @Put()
  async update(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(sharingConsentUpdateRequestSchema))
    body: SharingConsentUpdateRequest,
  ): Promise<SharingConsentResponse> {
    return this.sharingConsentService.update(user, body);
  }
}
