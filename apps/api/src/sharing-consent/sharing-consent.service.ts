import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { Prisma, SharingConsent, SharingScope, User } from '@repo/db';
import type {
  CoachSharingConsent,
  SharingConsentResponse,
  SharingConsentUpdateRequest,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';

type Db = Prisma.TransactionClient;

const SCOPE_RANK: Record<SharingScope, number> = {
  NONE: 0,
  SUMMARY_ONLY: 1,
  FULL_HABITS: 2,
};

/**
 * A member's per-coach consent to share personal habit data with each assigned
 * coach. Each grant is its own row and revoking stamps revokedAt, so full
 * grant/revoke history is kept. At most one row is active (revokedAt = null)
 * per `(organizationId, userId, coachId)`.
 */
@Injectable()
export class SharingConsentService {
  private readonly logger = new Logger(SharingConsentService.name);

  constructor(private readonly prisma: PrismaService) {}

  async get(caller: User): Promise<SharingConsentResponse> {
    return this.prisma.withTenantContext(caller, async (tx) => {
      const canShare = await this.canShare(tx, caller);
      if (!canShare) {
        return { scope: 'NONE', grantedAt: null, canShare: false, coaches: [] };
      }
      return this.buildResponse(tx, caller);
    });
  }

  async update(
    caller: User,
    { coachId, scope }: SharingConsentUpdateRequest,
  ): Promise<SharingConsentResponse> {
    const response = await this.prisma.withTenantContext(caller, async (tx) => {
      if (!(await this.canShare(tx, caller))) {
        throw new BadRequestException(
          'Sharing is only available to members of an organisation',
        );
      }

      const organizationId = caller.organizationId!;
      const assignment = await tx.coachMemberAssignment.findFirst({
        where: {
          organizationId,
          coachId,
          memberId: caller.id,
          unassignedAt: null,
        },
        select: { id: true },
      });
      if (!assignment) {
        throw new BadRequestException('Selected coach is not assigned to you');
      }

      const current = await this.findActiveForCoach(tx, caller, coachId);
      if (current?.scope !== scope) {
        if (current) {
          await tx.sharingConsent.updateMany({
            where: {
              organizationId,
              userId: caller.id,
              coachId,
              revokedAt: null,
            },
            data: { revokedAt: new Date() },
          });
        }
        if (scope !== 'NONE') {
          await tx.sharingConsent.create({
            data: {
              organizationId,
              userId: caller.id,
              coachId,
              scope,
              grantedAt: new Date(),
            },
          });
        }
      }

      return this.buildResponse(tx, caller);
    });

    this.logger.log(
      `User ${caller.id} set sharing scope for coach ${coachId} to ${scope}`,
    );
    return response;
  }

  /** Only members of an ORGANIZATION org have coaches to share with. */
  private async canShare(db: Db, caller: User): Promise<boolean> {
    if (caller.role !== 'MEMBER' || !caller.organizationId) {
      return false;
    }
    const organization = await db.organization.findFirst({
      where: { id: caller.organizationId },
      select: { type: true },
    });
    return organization?.type === 'ORGANIZATION';
  }

  private findActiveForCoach(
    db: Db,
    caller: User,
    coachId: string,
  ): Promise<SharingConsent | null> {
    return db.sharingConsent.findFirst({
      where: {
        organizationId: caller.organizationId!,
        userId: caller.id,
        coachId,
        revokedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async buildResponse(
    db: Db,
    caller: User,
  ): Promise<SharingConsentResponse> {
    const organizationId = caller.organizationId!;
    const [assignments, activeRows] = await Promise.all([
      db.coachMemberAssignment.findMany({
        where: {
          organizationId,
          memberId: caller.id,
          unassignedAt: null,
        },
        include: { coach: { select: { name: true } } },
        orderBy: { assignedAt: 'asc' },
      }),
      db.sharingConsent.findMany({
        where: {
          organizationId,
          userId: caller.id,
          coachId: { not: null },
          revokedAt: null,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const latestByCoach = new Map<string, SharingConsent>();
    for (const row of activeRows) {
      if (row.coachId && !latestByCoach.has(row.coachId)) {
        latestByCoach.set(row.coachId, row);
      }
    }

    const coaches: CoachSharingConsent[] = assignments.map((a) => {
      const consent = latestByCoach.get(a.coachId);
      return {
        coachId: a.coachId,
        coachName: a.coach.name,
        scope: consent?.scope ?? 'NONE',
        grantedAt: consent?.grantedAt ?? null,
      };
    });

    const highest = coaches.reduce<CoachSharingConsent | null>(
      (best, entry) =>
        !best || SCOPE_RANK[entry.scope] > SCOPE_RANK[best.scope]
          ? entry
          : best,
      null,
    );

    return {
      scope: highest?.scope ?? 'NONE',
      grantedAt: highest && highest.scope !== 'NONE' ? highest.grantedAt : null,
      canShare: true,
      coaches,
    };
  }
}
