import { InjectQueue } from '@nestjs/bullmq';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import { AI_JOB_OPTIONS } from '../ai-coaching/ai-coaching.constants';
import { isoWeekStartOf } from '../dashboard/schedule';
import { PrismaService } from '../database/prisma.service';
import { fromDbDate } from '../habits/habit-mapper';
import {
  PROGRAM_INSIGHT_CRON,
  PROGRAM_INSIGHT_SCHEDULE_ID,
  PROGRAM_INSIGHT_SCHEDULE_QUEUE,
} from './program-insights.constants';
import { ProgramInsightsService } from './program-insights.service';

const PAGE_SIZE = 100;

@Injectable()
export class ProgramInsightsScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(ProgramInsightsScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly insights: ProgramInsightsService,
    @InjectQueue(PROGRAM_INSIGHT_SCHEDULE_QUEUE) private readonly queue: Queue,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV !== 'test') await this.register();
  }

  async register(): Promise<void> {
    await this.queue.upsertJobScheduler(
      PROGRAM_INSIGHT_SCHEDULE_ID,
      { pattern: PROGRAM_INSIGHT_CRON, tz: 'UTC' },
      { name: PROGRAM_INSIGHT_SCHEDULE_ID, data: {}, opts: AI_JOB_OPTIONS },
    );
    this.logger.log('Program insights scheduled for Monday 06:00 UTC');
  }

  async enqueueOrganizations(scheduledAt: Date): Promise<void> {
    const weekStartDate = isoWeekStartOf(fromDbDate(scheduledAt));
    let cursor: string | undefined;
    let queued = 0;
    let failures = 0;
    do {
      const organizations = await this.prisma.organization.findMany({
        // Personal workspaces have one member, so they can never reach k >= 5
        where: { status: 'ACTIVE', type: 'ORGANIZATION' },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: PAGE_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      for (const { id } of organizations) {
        try {
          if (await this.insights.enqueueWeekly(id, weekStartDate)) queued++;
        } catch (cause) {
          failures++;
          const message =
            cause instanceof Error ? cause.message : String(cause);
          this.logger.warn(
            `Could not queue program insight for organization ${id}: ${message}`,
          );
        }
      }
      cursor =
        organizations.length === PAGE_SIZE
          ? organizations[organizations.length - 1]!.id
          : undefined;
    } while (cursor);
    this.logger.log(`Queued ${queued} program insights for ${weekStartDate}`);
    // Retry the sweep on failure: weekly keys skip organizations already queued.
    if (failures)
      throw new Error(`Could not queue ${failures} program insights`);
  }
}
