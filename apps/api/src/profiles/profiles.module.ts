import { Module } from '@nestjs/common';
import { AiCoachingModule } from '../ai-coaching/ai-coaching.module';
import { ProfilesController } from './profiles.controller';
import { ProfilesService } from './profiles.service';

@Module({
  imports: [AiCoachingModule],
  controllers: [ProfilesController],
  providers: [ProfilesService],
})
export class ProfilesModule {}
