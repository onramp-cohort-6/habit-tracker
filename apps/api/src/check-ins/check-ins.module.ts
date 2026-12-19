import { Module } from '@nestjs/common';
import {
  CHECK_IN_CHANGED_HOOK,
  NoopCheckInChangedHook,
} from './check-in-changed.hook';
import { CheckInsController } from './check-ins.controller';
import { CheckInsService } from './check-ins.service';

@Module({
  controllers: [CheckInsController],
  providers: [
    CheckInsService,
    {
      provide: CHECK_IN_CHANGED_HOOK,
      useClass: NoopCheckInChangedHook,
    },
  ],
  exports: [CheckInsService],
})
export class CheckInsModule {}
