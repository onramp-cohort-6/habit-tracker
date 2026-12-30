import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AiJob } from '@repo/db';
import {
  weeklyInsightJobPayloadSchema,
  weeklyInsightOutputSchema,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { NotifierService } from '../notifications/notifier.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { isoWeekStartOf, localDateFor } from '../dashboard/schedule';
import { toUtcMidnight } from '../habits/habit-mapper';
import {
  AI_COACH_PROVIDER,
  type AiCoachProvider,
} from '../ai-coaching/ai-coach.provider';
import { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import { buildWeeklyInsightContext } from './weekly-insight-context';

@Injectable()
export class WeeklyInsightsHandler {
  private readonly logger = new Logger(WeeklyInsightsHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboard: DashboardService,
    registry: AiHandlerRegistry,
    @Inject(AI_COACH_PROVIDER) private readonly provider: AiCoachProvider,
    private readonly notifier: NotifierService,
  ) {
    registry.register('WEEKLY_INSIGHT', (job) => this.handle(job));
  }

  async handle(job: AiJob): Promise<void> {
    if (!job.userId) throw new Error('WEEKLY_INSIGHT requires a userId');
    const { weekStartDate } = weeklyInsightJobPayloadSchema.parse(job.payload);
    if (isoWeekStartOf(weekStartDate) !== weekStartDate)
      throw new Error('Expected an ISO Monday');
    const scope = { organizationId: job.organizationId, userId: job.userId };
    const membership = await this.prisma.organizationMembership.findFirst({
      where: {
        userId: scope.userId,
        organizationId: scope.organizationId,
        role: 'MEMBER',
        status: 'ACTIVE',
        organization: { status: 'ACTIVE' },
        user: { onboardingCompleted: true },
      },
      include: { user: true },
    });
    if (!membership) return;
    const owner = {
      ...membership.user,
      organizationId: membership.organizationId,
      role: membership.role,
    };
    const stored = await this.prisma.withTenantContext(owner, (tx) =>
      tx.aiWeeklyInsight.findFirst({
        where: { ...scope, weekStartDate: toUtcMidnight(weekStartDate) },
        select: { id: true },
      }),
    );
    if (stored) return;
    const analytics = await this.dashboard.getMemberAnalytics(
      owner,
      localDateFor(job.createdAt, owner.timezone),
    );
    const context = buildWeeklyInsightContext(analytics, weekStartDate);
    const output = weeklyInsightOutputSchema.parse(
      await this.provider.generateWeeklyInsight(context),
    );
    if (output.weakestLifeArea !== context.weakestLifeArea)
      throw new Error('Weekly insight changed the computed weakest area');
    // No transaction remains open while the model runs. The unique week key
    // arbitrates concurrent deliveries without replacing a committed snapshot.
    const isNew = await this.prisma.withTenantContext(owner, async (tx) => {
      const eligible = await tx.organizationMembership.findFirst({
        where: {
          userId: scope.userId,
          organizationId: scope.organizationId,
          role: 'MEMBER',
          status: 'ACTIVE',
          organization: { status: 'ACTIVE' },
          user: { onboardingCompleted: true },
        },
        select: { id: true },
      });
      if (!eligible) return false;
      const area = await tx.lifeArea.findFirst({
        where: {
          organizationId: scope.organizationId,
          key: context.weakestLifeArea,
          isArchived: false,
          OR: [{ userId: null }, { userId: scope.userId }],
        },
        select: { id: true },
      });
      const { count } = await tx.aiWeeklyInsight.createMany({
        data: {
          ...scope,
          weekStartDate: toUtcMidnight(weekStartDate),
          weakestLifeAreaId: area?.id ?? null,
          summaryParagraph: output.summaryParagraph,
          metricsSnapshot: context,
        },
        skipDuplicates: true,
      });
      return count > 0;
    });
    if (!isNew) return;
    await this.notifier.notify({
      ...scope,
      kind: 'WEEKLY_INSIGHT',
      title: 'Your weekly insight is ready',
      body: 'See how your week went, and one thing to try next.',
      link: '/dashboard',
      eventKey: weekStartDate,
    });
    this.logger.log(`Stored weekly insight for job ${job.id}`);
  }
}
