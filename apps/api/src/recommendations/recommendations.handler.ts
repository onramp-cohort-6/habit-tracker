import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AiJob, Prisma } from '@repo/db';
import {
  lifeAreaKeySchema,
  recommendationJobPayloadSchema,
  recommendationSetSchema,
  type RecommendationSet,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { NotifierService } from '../notifications/notifier.service';
import { AiHandlerRegistry } from '../ai-coaching/ai-handler-registry.service';
import {
  AI_COACH_PROVIDER,
  type AiCoachProvider,
} from '../ai-coaching/ai-coach.provider';
import { toFrequencyConfigJson } from '../habits/habit-mapper';
import {
  buildRecommendationContext,
  DISMISSED_LOOKBACK_MS,
  normalizeRecommendationTitle,
} from './recommendation-context';

@Injectable()
export class RecommendationsHandler {
  private readonly logger = new Logger(RecommendationsHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    registry: AiHandlerRegistry,
    @Inject(AI_COACH_PROVIDER) private readonly provider: AiCoachProvider,
    private readonly notifier: NotifierService,
  ) {
    registry.register('RECOMMENDATIONS', (job) => this.handle(job));
  }

  protected now(): Date {
    return new Date();
  }

  private async exclusions(
    tx: Prisma.TransactionClient,
    scope: { organizationId: string; userId: string },
    now: Date,
  ) {
    const [active, dismissed] = await Promise.all([
      tx.habit.findMany({
        where: { ...scope, isArchived: false },
        select: { title: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      tx.aiRecommendation.findMany({
        where: {
          ...scope,
          status: 'DISMISSED',
          updatedAt: { gte: new Date(now.getTime() - DISMISSED_LOOKBACK_MS) },
        },
        select: { title: true },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
    ]);
    return {
      active: active.map((row) => row.title),
      dismissed: dismissed.map((row) => row.title),
    };
  }

  async handle(job: AiJob): Promise<void> {
    if (!job.userId) throw new Error('RECOMMENDATIONS job requires a userId');
    const { triggerHash } = recommendationJobPayloadSchema.parse(job.payload);
    const scope = { organizationId: job.organizationId, userId: job.userId };
    const membership = await this.prisma.organizationMembership.findFirst({
      where: {
        userId: scope.userId,
        organizationId: scope.organizationId,
        status: 'ACTIVE',
      },
      include: { user: true },
    });
    // Coaches/admins do not own habits (Docs/02); Y4 can still save their profiles.
    if (!membership || membership.role !== 'MEMBER') return;
    const owner = {
      ...membership.user,
      organizationId: membership.organizationId,
      role: membership.role,
    };
    const now = this.now();
    const snapshot = await this.prisma.withTenantContext(owner, async (tx) => {
      const profile = await tx.userProfile.findFirst({ where: scope });
      const stored = await tx.aiRecommendation.findFirst({
        where: { ...scope, aiJobId: job.id },
        select: { id: true },
      });
      if (!profile || profile.triggerHash !== triggerHash || stored)
        return null;
      const excluded = await this.exclusions(tx, scope, now);
      return { profile, ...excluded };
    });
    if (!snapshot) return;
    const context = buildRecommendationContext(
      snapshot.profile,
      snapshot.active,
      snapshot.dismissed,
      now,
    );
    // No transaction is held while a local model runs.
    const output = recommendationSetSchema.parse(
      await this.provider.generateRecommendations(context),
    );

    const storedCount = await this.prisma.withTenantContext(
      owner,
      async (tx) => {
        // Match the profile-save lock: stale generations cannot commit across a profile change.
        const locked = await tx.organizationMembership.updateMany({
          where: {
            userId: scope.userId,
            organizationId: scope.organizationId,
            status: 'ACTIVE',
          },
          data: { updatedAt: this.now() },
        });
        if (!locked.count) return 0;
        const profile = await tx.userProfile.findFirst({ where: scope });
        if (profile?.triggerHash !== triggerHash) return 0;
        const stored = await tx.aiRecommendation.findFirst({
          where: {
            ...scope,
            OR: [
              { aiJobId: job.id },
              {
                aiJob: {
                  organizationId: scope.organizationId,
                  userId: scope.userId,
                  OR: [
                    { createdAt: { gt: job.createdAt } },
                    { createdAt: job.createdAt, id: { gt: job.id } },
                  ],
                },
              },
            ],
          },
          select: { id: true },
        });
        if (stored) return 0;
        const excluded = await this.exclusions(tx, scope, this.now());
        this.validateTitles(output, [
          ...excluded.active,
          ...excluded.dismissed,
        ]);
        const areas = await tx.lifeArea.findMany({
          where: {
            organizationId: scope.organizationId,
            isArchived: false,
            OR: [{ userId: null }, { userId: scope.userId }],
            key: { in: [...lifeAreaKeySchema.options] },
          },
        });
        const data = lifeAreaKeySchema.options.flatMap((key) => {
          const area = areas.find((row) => row.key === key);
          if (!area) throw new Error(`Default life area ${key} is unavailable`);
          return output.recommendations[key].map((suggestion) => ({
            ...scope,
            lifeAreaId: area.id,
            aiJobId: job.id,
            profileTriggerHash: triggerHash,
            title: suggestion.title,
            rationale: suggestion.rationale,
            suggestedFrequencyType: suggestion.frequency.frequencyType,
            suggestedFrequencyConfig: toFrequencyConfigJson(
              suggestion.frequency,
            ),
          }));
        });
        await tx.aiRecommendation.updateMany({
          where: { ...scope, status: 'PENDING' },
          data: { status: 'SUPERSEDED' },
        });
        await tx.aiRecommendation.createMany({ data });
        this.logger.log(
          `Stored ${data.length} recommendations for job ${job.id}`,
        );
        return data.length;
      },
    );
    if (storedCount === 0) return;
    await this.notifier.notify({
      ...scope,
      kind: 'IDEAS_READY',
      title: `${storedCount} new ideas are ready`,
      body: 'Pick the ones that fit your goals.',
      link: '/suggestions',
      eventKey: `job:${job.id}`,
    });
  }

  private validateTitles(output: RecommendationSet, excluded: string[]) {
    const seen = new Set(excluded.map(normalizeRecommendationTitle));
    for (const suggestions of Object.values(output.recommendations)) {
      for (const { title } of suggestions) {
        const normalized = normalizeRecommendationTitle(title);
        if (seen.has(normalized))
          throw new Error(
            'Recommendations repeat an active, dismissed, or duplicate title',
          );
        seen.add(normalized);
      }
    }
  }
}
