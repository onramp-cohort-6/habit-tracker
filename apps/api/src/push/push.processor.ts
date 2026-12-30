import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import {
  PushDevicesService,
  type SendPushJobData,
} from './push-devices.service';
import { PUSH_QUEUE } from './push.constants';

@Processor(PUSH_QUEUE, { concurrency: 5 })
export class PushProcessor extends WorkerHost {
  constructor(private readonly devices: PushDevicesService) {
    super();
  }

  async process(job: Job<SendPushJobData>): Promise<void> {
    await this.devices.send(job.data);
  }
}
