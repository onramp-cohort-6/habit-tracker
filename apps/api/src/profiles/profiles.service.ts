import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { User, UserProfile } from '@repo/db';
import type {
  OnboardingCompleteRequest,
  ProfileResponse,
  ProfileUpdateRequest,
  ProfileUpdateResponse,
} from '@repo/contracts';
import { AiJobsService } from '../ai-coaching/ai-jobs.service';
import { PrismaService } from '../database/prisma.service';
import { computeTriggerHash } from './trigger-hash';

function requireOrganization(caller: User): string {
  if (!caller.organizationId)
    throw new ForbiddenException('An organization is required for a profile');
  return caller.organizationId;
}

function toProfileResponse(
  profile: UserProfile | null,
  user: Pick<User, 'timezone' | 'onboardingCompleted'>,
): ProfileResponse {
  return {
    dateOfBirth: profile?.dateOfBirth?.toISOString().slice(0, 10) ?? null,
    jobTitle: profile?.jobTitle ?? null,
    goals: profile?.goals ?? [],
    stressLevel: profile?.stressLevel ?? null,
    sleepHours: profile?.sleepHours == null ? null : Number(profile.sleepHours),
    timezone: user.timezone,
    bio: profile?.bio ?? null,
    phoneNumber: profile?.phoneNumber ?? null,
    onboardingCompleted: user.onboardingCompleted,
  };
}

@Injectable()
export class ProfilesService {
  private readonly logger = new Logger(ProfilesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: AiJobsService,
  ) {}

  async get(caller: User): Promise<ProfileResponse> {
    const organizationId = requireOrganization(caller);
    return this.prisma.withTenantContext(caller, async (tx) => {
      const membership = await tx.organizationMembership.findFirst({
        where: { userId: caller.id, organizationId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!membership) throw new NotFoundException('Profile owner not found');
      const user = await tx.user.findUnique({
        where: { id: caller.id },
      });
      if (!user) throw new NotFoundException('Profile owner not found');
      const profile = await tx.userProfile.findFirst({
        where: { organizationId, userId: caller.id },
      });
      const activeGoals = await tx.goal.findMany({
        where: { organizationId, userId: caller.id, isArchived: false },
        select: { title: true },
        orderBy: { createdAt: 'asc' },
      });
      const response = toProfileResponse(profile, user);
      return activeGoals.length > 0
        ? { ...response, goals: activeGoals.map((g) => g.title) }
        : response;
    });
  }

  update(
    caller: User,
    body: ProfileUpdateRequest,
  ): Promise<ProfileUpdateResponse> {
    return this.save(caller, body, false);
  }

  completeOnboarding(
    caller: User,
    body: OnboardingCompleteRequest,
  ): Promise<ProfileUpdateResponse> {
    return this.save(caller, body, true);
  }

  private async save(
    caller: User,
    body: ProfileUpdateRequest,
    completeOnboarding: boolean,
  ): Promise<ProfileUpdateResponse> {
    const organizationId = requireOrganization(caller);
    const scope = { organizationId, userId: caller.id };
    const { timezone, ...fields } = body;
    const result = await this.prisma.withTenantContext(caller, async (tx) => {
      // Lock this membership row before reading the profile, serializing concurrent
      // saves without locking another member. Profile/user/job writes commit together.
      const locked = await tx.organizationMembership.updateMany({
        where: { userId: caller.id, organizationId, status: 'ACTIVE' },
        data: { updatedAt: new Date() },
      });
      if (!locked.count) throw new NotFoundException('Profile owner not found');
      await tx.user.update({
        where: { id: caller.id },
        data: {
          timezone,
          onboardingCompleted: completeOnboarding ? true : undefined,
          updatedAt: new Date(),
        },
      });
      const previous = await tx.userProfile.findFirst({ where: scope });
      const previousTriggers = {
        jobTitle: previous?.jobTitle ?? null,
        goals: previous?.goals ?? [],
        stressLevel: previous?.stressLevel ?? null,
      };
      const triggerHash = computeTriggerHash({
        jobTitle: body.jobTitle ?? previousTriggers.jobTitle,
        goals: body.goals ?? previousTriggers.goals,
        stressLevel: body.stressLevel ?? previousTriggers.stressLevel,
      });
      const hashChanged =
        triggerHash !==
        (previous?.triggerHash ?? computeTriggerHash(previousTriggers));
      const data = {
        ...fields,
        dateOfBirth: body.dateOfBirth
          ? new Date(`${body.dateOfBirth}T00:00:00.000Z`)
          : undefined,
        triggerHash,
      };
      const profile = await tx.userProfile.upsert({
        where: { userId_organizationId: scope },
        create: { ...scope, ...data },
        update: data,
      });
      // Reconcile personal Goal rows when profile goals are explicitly updated
      if (body.goals !== undefined) {
        const existingGoals = await tx.goal.findMany({
          where: {
            organizationId,
            userId: caller.id,
            coachId: null,
            isArchived: false,
          },
          select: { id: true, title: true },
        });
        const norm = (s: string) =>
          s.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
        const desired = new Set(body.goals.map(norm));
        const current = new Set(existingGoals.map((g) => norm(g.title)));
        const toArchive = existingGoals
          .filter((g) => !desired.has(norm(g.title)))
          .map((g) => g.id);
        if (toArchive.length > 0) {
          await tx.goal.updateMany({
            where: { id: { in: toArchive }, organizationId, userId: caller.id },
            data: { isArchived: true },
          });
        }
        for (const title of body.goals) {
          const normalized = norm(title);
          if (!current.has(normalized)) {
            await tx.goal.create({
              data: {
                organizationId,
                userId: caller.id,
                coachId: null,
                title,
              },
            });
            current.add(normalized);
          }
        }
      }
      const user = await tx.user.findUniqueOrThrow({
        where: { id: caller.id },
      });
      const idempotencyKey = `rec-${organizationId}-${caller.id}-${triggerHash}`;
      const payload = { triggerHash };
      const job =
        completeOnboarding || hashChanged
          ? await this.jobs.reserve(
              'RECOMMENDATIONS',
              organizationId,
              caller.id,
              payload,
              idempotencyKey,
              tx,
            )
          : await tx.aiJob.findFirst({
              where: {
                ...scope,
                jobType: 'RECOMMENDATIONS',
                idempotencyKey,
                status: 'QUEUED',
                bullmqJobId: null,
              },
            });
      return {
        profile: toProfileResponse(profile, user),
        job,
        payload,
        idempotencyKey,
      };
    });

    let refreshQueued = false;
    if (result.job) {
      try {
        // A worker must not load the profile until the transaction has committed.
        const job = await this.jobs.enqueue(
          'RECOMMENDATIONS',
          organizationId,
          caller.id,
          result.payload,
          result.idempotencyKey,
        );
        refreshQueued = job.status === 'QUEUED' || job.status === 'PROCESSING';
      } catch {
        this.logger.warn(`Recommendation enqueue failed for user ${caller.id}`);
        throw new ServiceUnavailableException(
          'Profile saved, but recommendation refresh is unavailable. Retry this request.',
        );
      }
    }
    return { profile: result.profile, refreshQueued };
  }
}
