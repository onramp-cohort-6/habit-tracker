import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { Prisma, SharingConsent, User } from '@repo/db';
import type {
  SharingConsentResponse,
  SharingConsentUpdateRequest,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';

type Db = PrismaService | Prisma.TransactionClient;

/**
 * A member's consent to share their weekly summary with their organization's
 * coaches and admins. Each grant is its own row and revoking stamps revokedAt,
 * so the full grant/revoke history is kept. At most one row is active
 * (revokedAt = null) per member and organization.
 */
@Injectable()
export class SharingConsentService {
  private readonly logger = new Logger(SharingConsentService.name);

  constructor(private readonly prisma: PrismaService) {}

  async get(caller: User): Promise<SharingConsentResponse> {
    const canShare = await this.canShare(caller);
    const active = canShare ? await this.findActive(this.prisma, caller) : null;
    return toResponse(active, canShare);
  }

  async update(
    caller: User,
    { scope }: SharingConsentUpdateRequest,
  ): Promise<SharingConsentResponse> {
    if (!(await this.canShare(caller))) {
      throw new BadRequestException(
        'Sharing is only available to members of an organisation',
      );
    }

    const active = await this.prisma.$transaction(async (tx) => {
      const current = await this.findActive(tx, caller);
      if (current?.scope === scope) {
        return current; // already in this state
      }
      if (current) {
        await this.revokeActive(tx, caller);
      }
      if (scope === 'NONE') {
        return null;
      }
      return tx.sharingConsent.create({
        data: {
          organizationId: caller.organizationId!,
          userId: caller.id,
          scope,
          grantedAt: new Date(),
        },
      });
    });

    this.logger.log(`User ${caller.id} set sharing scope to ${scope}`);
    return toResponse(active, true);
  }

  /** Only members of an ORGANIZATION org have coaches to share with. */
  private async canShare(caller: User): Promise<boolean> {
    if (caller.role !== 'MEMBER' || !caller.organizationId) {
      return false;
    }
    const organization = await this.prisma.organization.findFirst({
      where: { id: caller.organizationId },
      select: { type: true },
    });
    return organization?.type === 'ORGANIZATION';
  }

  private findActive(db: Db, caller: User): Promise<SharingConsent | null> {
    return db.sharingConsent.findFirst({
      where: {
        organizationId: caller.organizationId!,
        userId: caller.id,
        revokedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async revokeActive(db: Db, caller: User): Promise<void> {
    await db.sharingConsent.updateMany({
      where: {
        organizationId: caller.organizationId!,
        userId: caller.id,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }
}

function toResponse(
  active: SharingConsent | null,
  canShare: boolean,
): SharingConsentResponse {
  return {
    scope: active?.scope ?? 'NONE',
    grantedAt: active?.grantedAt ?? null,
    canShare,
  };
}
