import { Module } from '@nestjs/common';
import { SharingConsentController } from './sharing-consent.controller';
import { SharingConsentService } from './sharing-consent.service';

@Module({
  providers: [SharingConsentService],
  controllers: [SharingConsentController],
})
export class SharingConsentModule {}
