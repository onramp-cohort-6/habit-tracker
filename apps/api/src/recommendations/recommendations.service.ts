import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AiRecommendation, User } from '@repo/db';
import type {
  AiRecommendationResponse,
  RecommendationAcceptResponse,
  RecommendationListRequest,
  RecommendationListResponse,
  RecommendationRefreshResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';
import { HabitsService } from '../habits/habits.service';
import { requireOrganizationId, toFrequency } from '../habits/habit-mapper';
import {
  nextRefreshAt,
  recommendationRefreshKey,
} from './recommendation-context';

function toResponse(row: AiRecommendation): AiRecommendationResponse {
  return {
    id: row.id,
    lifeAreaId: row.lifeAreaId,
    title: row.title,
    rationale: row.rationale,
    suggestedFrequency: toFrequency(
      row.suggestedFrequencyType,
      row.suggestedFrequencyConfig,
    ),
    status: row.status,
    acceptedHabitId: row.acceptedHabitId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class RecommendationsService {
  private readonly logger = new Logger(RecommendationsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: AiJobsService,
    private readonly habits: HabitsService,
  ) {}
  protected now(): Date {
    return new Date();
  }

  async list(
    caller: User,
    query: RecommendationListRequest,
  ): Promise<RecommendationListResponse> {
    const organizationId = requireOrganizationId(caller);
    const scope = { organizationId, userId: caller.id };
    const now = this.now();
    return this.prisma.withTenantContext(caller, async (tx) => {
      const areas = await tx.lifeArea.findMany({
        where: {
          organizationId,
          isArchived: false,
          OR: [{ userId: null }, { userId: caller.id }],
          ...(query.lifeAreaId ? { id: query.lifeAreaId } : {}),
        },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      });
      const rows = await tx.aiRecommendation.findMany({
        where: {
          ...scope,
          status: 'PENDING',
          lifeAreaId: { in: areas.map((area) => area.id) },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      });
      const latest = await tx.aiJob.findFirst({
        where: { ...scope, jobType: 'RECOMMENDATIONS' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      const manual = await tx.aiJob.findFirst({
        where: {
          ...scope,
          jobType: 'RECOMMENDATIONS',
          idempotencyKey: recommendationRefreshKey(
            organizationId,
            caller.id,
            now,
          ),
        },
        select: { id: true },
      });
      return {
        groups: areas.map((lifeArea) => ({
          lifeArea,
          recommendations: rows
            .filter((row) => row.lifeAreaId === lifeArea.id)
            .map(toResponse),
        })),
        latestJob: latest && {
          id: latest.id,
          jobType: latest.jobType,
          status: latest.status,
        },
        nextRefreshAt: manual ? nextRefreshAt(now) : null,
      };
    });
  }

  async refresh(caller: User): Promise<RecommendationRefreshResponse> {
    const organizationId = requireOrganizationId(caller);
    const scope = { organizationId, userId: caller.id };
    const now = this.now();
    const key = recommendationRefreshKey(organizationId, caller.id, now);
    const reservation = await this.prisma.withTenantContext(
      caller,
      async (tx) => {
        const locked = await tx.organizationMembership.updateMany({
          where: { userId: caller.id, organizationId, status: 'ACTIVE' },
          data: { updatedAt: now },
        });
        if (!locked.count)
          throw new NotFoundException('Profile owner not found');
        const existing = await tx.aiJob.findFirst({
          where: { ...scope, jobType: 'RECOMMENDATIONS', idempotencyKey: key },
        });
        if (existing) {
          if (existing.status === 'QUEUED' && !existing.bullmqJobId)
            return existing;
          throw new HttpException(
            'Recommendations were already requested in this 10-minute window. Try again after the next refresh time.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        const profile = await tx.userProfile.findFirst({ where: scope });
        if (!profile?.triggerHash || !caller.onboardingCompleted)
          throw new UnprocessableEntityException(
            'Complete onboarding before refreshing recommendations',
          );
        return this.jobs.reserve(
          'RECOMMENDATIONS',
          organizationId,
          caller.id,
          { triggerHash: profile.triggerHash },
          key,
          tx,
        );
      },
    );
    try {
      const job = await this.jobs.enqueue(
        'RECOMMENDATIONS',
        organizationId,
        caller.id,
        reservation.payload,
        key,
      );
      this.logger.log(`Queued recommendation refresh ${job.id}`);
      return {
        job: { id: job.id, jobType: job.jobType, status: job.status },
        nextRefreshAt: nextRefreshAt(now),
      };
    } catch {
      throw new ServiceUnavailableException(
        'Recommendation refresh is unavailable. Retry this request.',
      );
    }
  }

  async accept(
    caller: User,
    id: string,
  ): Promise<RecommendationAcceptResponse> {
    const scope = {
      organizationId: requireOrganizationId(caller),
      userId: caller.id,
    };
    return this.prisma.withTenantContext(caller, async (tx) => {
      await tx.organizationMembership.updateMany({
        where: {
          userId: caller.id,
          organizationId: scope.organizationId,
          status: 'ACTIVE',
        },
        data: { updatedAt: this.now() },
      });
      const existing = await tx.aiRecommendation.findFirst({
        where: { id, ...scope },
      });
      if (!existing) throw new NotFoundException('Recommendation not found');
      if (existing.status !== 'PENDING')
        throw new ConflictException(
          'Recommendation has already been processed',
        );
      const claimed = await tx.aiRecommendation.updateMany({
        where: { id, ...scope, status: 'PENDING' },
        data: { status: 'ACCEPTED' },
      });
      if (claimed.count !== 1)
        throw new ConflictException(
          'Recommendation has already been processed',
        );
      const habit = await this.habits.createHabit(tx, {
        ...scope,
        lifeAreaId: existing.lifeAreaId,
        title: existing.title,
        ...toFrequency(
          existing.suggestedFrequencyType,
          existing.suggestedFrequencyConfig,
        ),
      });
      const recommendation = await tx.aiRecommendation.update({
        where: { id, ...scope },
        data: { acceptedHabitId: habit.id },
      });
      this.logger.log(`Accepted recommendation ${id} as habit ${habit.id}`);
      return { recommendation: toResponse(recommendation), habit };
    });
  }

  async dismiss(caller: User, id: string): Promise<AiRecommendationResponse> {
    const scope = {
      organizationId: requireOrganizationId(caller),
      userId: caller.id,
    };
    return this.prisma.withTenantContext(caller, async (tx) => {
      await tx.organizationMembership.updateMany({
        where: {
          userId: caller.id,
          organizationId: scope.organizationId,
          status: 'ACTIVE',
        },
        data: { updatedAt: this.now() },
      });
      const existing = await tx.aiRecommendation.findFirst({
        where: { id, ...scope },
      });
      if (!existing) throw new NotFoundException('Recommendation not found');
      if (existing.status !== 'PENDING')
        throw new ConflictException(
          'Recommendation has already been processed',
        );
      const now = this.now();
      const claimed = await tx.aiRecommendation.updateMany({
        where: { id, ...scope, status: 'PENDING' },
        data: { status: 'DISMISSED', updatedAt: now },
      });
      if (claimed.count !== 1)
        throw new ConflictException(
          'Recommendation has already been processed',
        );
      this.logger.log(`Dismissed recommendation ${id}`);
      return toResponse({ ...existing, status: 'DISMISSED', updatedAt: now });
    });
  }
}
