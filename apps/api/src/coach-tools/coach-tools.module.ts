import { Module } from '@nestjs/common';
import { CoachToolsController } from './coach-tools.controller';
import { CoachToolsService } from './coach-tools.service';

@Module({
  controllers: [CoachToolsController],
  providers: [CoachToolsService],
  exports: [CoachToolsService],
})
export class CoachToolsModule {}
