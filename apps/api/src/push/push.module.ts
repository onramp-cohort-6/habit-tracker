import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { PushDevicesService } from './push-devices.service';
import { PushSenderService } from './push-sender.service';
import { PUSH_QUEUE } from './push.constants';
import { PushController } from './push.controller';
import { PushProcessor } from './push.processor';

@Module({
  imports: [
    BullModule.registerQueue({
      name: PUSH_QUEUE,
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: { age: 60 * 60 },
        removeOnFail: { age: 24 * 60 * 60 },
      },
    }),
  ],
  controllers: [PushController],
  providers: [PushDevicesService, PushSenderService, PushProcessor],
  exports: [PushDevicesService],
})
export class PushModule {}
