import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { AI_COACH_PROVIDER } from './ai-coach.provider';
import { StubAiCoachProvider } from './stub-ai-coach.provider';
import { OllamaAiCoachProvider } from './ollama-ai-coach.provider';
import { AI_COACHING_QUEUE, AI_JOB_OPTIONS } from './ai-coaching.constants';
import { AiJobsService } from './ai-jobs.service';
import { AiHandlerRegistry } from './ai-handler-registry.service';
import { AiCoachingProcessor } from './ai-coaching.processor';
import { AiCoachingController } from './ai-coaching.controller';

@Module({
  imports: [
    ConfigModule,
    BullModule.registerQueue({
      name: AI_COACHING_QUEUE,
      defaultJobOptions: AI_JOB_OPTIONS,
    }),
  ],
  controllers: [AiCoachingController],
  providers: [
    StubAiCoachProvider,
    OllamaAiCoachProvider,
    AiJobsService,
    AiHandlerRegistry,
    AiCoachingProcessor,
    {
      provide: AI_COACH_PROVIDER,
      inject: [ConfigService, StubAiCoachProvider, OllamaAiCoachProvider],
      useFactory: (
        config: ConfigService,
        stub: StubAiCoachProvider,
        ollama: OllamaAiCoachProvider,
      ) => (config.get('AI_PROVIDER') === 'ollama' ? ollama : stub),
    },
  ],
  exports: [AI_COACH_PROVIDER, AiJobsService, AiHandlerRegistry],
})
export class AiCoachingModule {}
