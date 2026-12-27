import { InjectQueue } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../database/prisma.service';
import { AI_JOB_OPTIONS } from '../ai-coaching/ai-coaching.constants';
import { WeeklyInsightsService } from './weekly-insights.service';
import {
  WEEKLY_INSIGHT_CRON,
  WEEKLY_INSIGHT_SCHEDULE_ID,
  WEEKLY_INSIGHT_SCHEDULE_QUEUE,
} from './weekly-insights.constants';
import { weeklyInsightWeek } from './weekly-insight-week';

const PAGE_SIZE = 100;

@Injectable()
export class WeeklyInsightsScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(WeeklyInsightsScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly insights: WeeklyInsightsService,
    @InjectQueue(WEEKLY_INSIGHT_SCHEDULE_QUEUE) private readonly queue: Queue,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV !== 'test') await this.register();
  }

  async register(): Promise<void> {
    await this.queue.upsertJobScheduler(
      WEEKLY_INSIGHT_SCHEDULE_ID,
      { pattern: WEEKLY_INSIGHT_CRON, tz: 'UTC' },
      { name: WEEKLY_INSIGHT_SCHEDULE_ID, data: {}, opts: AI_JOB_OPTIONS },
    );
    this.logger.log('Weekly insights scheduled for Monday 06:00 UTC');
  }

  async enqueueMembers(scheduledAt: Date): Promise<void> {
    const weekStartDate = weeklyInsightWeek(scheduledAt);
    let organizationCursor: string | undefined;
    let failures = 0;
    do {
      const organizations = await this.prisma.organization.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: PAGE_SIZE,
        ...(organizationCursor
          ? { cursor: { id: organizationCursor }, skip: 1 }
          : {}),
      });
      for (const organization of organizations) {
        let memberCursor: string | undefined;
        do {
          const members = await this.prisma.organizationMembership.findMany({
            where: {
              organizationId: organization.id,
              role: 'MEMBER',
              status: 'ACTIVE',
              user: { onboardingCompleted: true },
            },
            select: { id: true, userId: true },
            orderBy: { id: 'asc' },
            take: PAGE_SIZE,
            ...(memberCursor ? { cursor: { id: memberCursor }, skip: 1 } : {}),
          });
          for (const member of members) {
            try {
              await this.insights.enqueue(
                organization.id,
                member.userId,
                weekStartDate,
              );
            } catch {
              failures++;
              this.logger.warn(
                `Could not queue weekly insight for user ${member.userId}`,
              );
            }
          }
          memberCursor =
            members.length === PAGE_SIZE
              ? members[members.length - 1]!.id
              : undefined;
        } while (memberCursor);
      }
      organizationCursor =
        organizations.length === PAGE_SIZE
          ? organizations[organizations.length - 1]!.id
          : undefined;
    } while (organizationCursor);
    // Retry the sweep on partial publication failures; weekly keys deduplicate
    // members already queued, so one unavailable member does not block the rest.
    if (failures)
      throw new Error(`Could not queue ${failures} weekly insights`);
  }
}
