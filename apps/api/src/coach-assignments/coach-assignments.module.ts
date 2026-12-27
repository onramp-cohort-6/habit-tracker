import { Module } from '@nestjs/common';
import { CoachAssignmentsController } from './coach-assignments.controller';
import { CoachAssignmentsService } from './coach-assignments.service';

@Module({
  controllers: [CoachAssignmentsController],
  providers: [CoachAssignmentsService],
  exports: [CoachAssignmentsService],
})
export class CoachAssignmentsModule {}
