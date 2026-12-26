import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { randomBytes } from 'crypto';
import type { OrganizationInvite, User } from '@repo/db';
import type {
  OrganizationInviteCreateRequest,
  OrganizationInviteCreateResponse,
  OrganizationInviteListResponse,
  OrganizationInviteResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { hashToken } from '../common';
import { MAIL_JOBS, MAIL_QUEUE } from '../mail/mail.constants';
import type { SendInviteJobData } from '../mail/mail.processor';

const INVITE_TTL_DAYS = 7;

/**
 * Org-scoped invite links. Only the SHA-256 of each token is stored; the raw
 * link is returned once on creation (and emailed when an address is given).
 * Signup with the token lives in RegistrationService.
 */
@Injectable()
export class OrganizationInvitesService {
  private readonly logger = new Logger(OrganizationInvitesService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(MAIL_QUEUE) private readonly mailQueue: Queue,
  ) {}

  async create(
    caller: User,
    input: OrganizationInviteCreateRequest,
  ): Promise<OrganizationInviteCreateResponse> {
    const organizationId = this.requireOrganization(caller);

    if (caller.role === 'COACH' && input.targetRole !== 'MEMBER') {
      throw new ForbiddenException('Coaches can only invite members');
    }

    const token = randomBytes(32).toString('hex');
    const { invite, organizationName } = await this.prisma.withTenantContext(
      caller,
      async (tx) => {
        const organization = await tx.organization.findFirst({
          where: { id: organizationId },
          select: { name: true, status: true },
        });
        if (organization?.status !== 'ACTIVE') {
          throw new ForbiddenException(
            'Your organisation must be approved before you can invite people',
          );
        }

        if (input.email) {
          const existing = await tx.user.findUnique({
            where: { email: input.email },
            select: { id: true },
          });
          if (existing) {
            throw new ConflictException('This person already has an account');
          }
        }

        const invite = await tx.organizationInvite.create({
          data: {
            organizationId,
            tokenHash: hashToken(token),
            targetRole: input.targetRole,
            email: input.email ?? null,
            expiresAt: new Date(
              Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000,
            ),
          },
        });
        return { invite, organizationName: organization.name };
      },
    );
    const inviteUrl = `${process.env.APP_URL}/login?invite=${token}`;

    if (input.email) {
      const job: SendInviteJobData = {
        email: input.email,
        inviteUrl,
        organizationName,
        inviterName: caller.name,
        role: input.targetRole,
      };
      await this.mailQueue.add(MAIL_JOBS.SEND_INVITE, job);
    }

    this.logger.log(
      `Invite ${invite.id} (${invite.targetRole}) created in organization ${organizationId}`,
    );
    return { invite: toInviteResponse(invite), inviteUrl };
  }

  async list(caller: User): Promise<OrganizationInviteListResponse> {
    const organizationId = this.requireOrganization(caller);

    const invites = await this.prisma.withTenantContext(caller, (tx) =>
      tx.organizationInvite.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
      }),
    );
    return { invites: invites.map((invite) => toInviteResponse(invite)) };
  }

  private requireOrganization(caller: User): string {
    if (!caller.organizationId) {
      throw new ForbiddenException('You do not belong to an organisation');
    }
    return caller.organizationId;
  }
}

function toInviteResponse(
  invite: OrganizationInvite,
  now = new Date(),
): OrganizationInviteResponse {
  const status = invite.acceptedAt
    ? 'ACCEPTED'
    : invite.expiresAt <= now
      ? 'EXPIRED'
      : 'PENDING';

  return {
    id: invite.id,
    email: invite.email,
    targetRole: invite.targetRole,
    status,
    expiresAt: invite.expiresAt,
    acceptedAt: invite.acceptedAt,
    createdAt: invite.createdAt,
  };
}
