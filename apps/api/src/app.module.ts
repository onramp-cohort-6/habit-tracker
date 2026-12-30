import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { MailModule } from './mail/mail.module';
import { NotifierModule } from './notifications/notifier.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { MembershipsModule } from './memberships/memberships.module';
import { CoachAssignmentsModule } from './coach-assignments/coach-assignments.module';
import { CoachToolsModule } from './coach-tools/coach-tools.module';
import { GoalsModule } from './goals/goals.module';
import { GoalTemplatesModule } from './goal-templates/goal-templates.module';
import { GoalDraftsModule } from './goal-drafts/goal-drafts.module';
import { SharingConsentModule } from './sharing-consent/sharing-consent.module';
import { HabitsModule } from './habits/habits.module';
import { CheckInsModule } from './check-ins/check-ins.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DatabaseModule } from './database/database.module';
import { validateEnv } from './config/env';
import { AiCoachingModule } from './ai-coaching/ai-coaching.module';
import { ProgramInsightsModule } from './program-insights/program-insights.module';
import { HabitAdjustmentsModule } from './habit-adjustments/habit-adjustments.module';
import { ProfilesModule } from './profiles/profiles.module';
import { RecommendationsModule } from './recommendations/recommendations.module';
import { RewardsModule } from './rewards/rewards.module';
import { WeeklyInsightsModule } from './weekly-insights/weekly-insights.module';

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
    NotifierModule,
    NotificationsModule,
    OrganizationsModule,
    MembershipsModule,
    CoachAssignmentsModule,
    CoachToolsModule,
    GoalsModule,
    GoalTemplatesModule,
    GoalDraftsModule,
    SharingConsentModule,
    HabitsModule,
    CheckInsModule,
    DashboardModule,
    AiCoachingModule,
    ProgramInsightsModule,
    HabitAdjustmentsModule,
    ProfilesModule,
    RecommendationsModule,
    WeeklyInsightsModule,
    RewardsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
