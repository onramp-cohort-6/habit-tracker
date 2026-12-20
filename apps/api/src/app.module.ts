import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { MailModule } from './mail/mail.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { SharingConsentModule } from './sharing-consent/sharing-consent.module';
import { DatabaseModule } from './database/database.module';
import { validateEnv } from './config/env';
import { AiCoachingModule } from './ai-coaching/ai-coaching.module';

@Module({
  imports: [
    ConfigModule.forRoot({ validate: validateEnv }),
    BullModule.forRoot({
      connection: {
        url: process.env.REDIS_URL,
      },
    }),
    DatabaseModule,
    AuthModule,
    MailModule,
    OrganizationsModule,
    SharingConsentModule,
    AiCoachingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
