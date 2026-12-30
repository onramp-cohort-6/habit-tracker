import {
  BadRequestException,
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
  OrganizationInviteAcceptRequest,
  OrganizationInviteAcceptResponse,
  OrganizationInviteCreateRequest,
  OrganizationInviteCreateResponse,
  OrganizationInviteListResponse,
  OrganizationInviteResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { AuthService } from '../auth/auth.service';
import { SessionService } from '../auth/session.service';
import {
  toMembershipResponse,
  userMembershipSelect,
} from '../auth/to-user-response';
import { hashToken } from '../common';
import { MAIL_JOBS, MAIL_QUEUE } from '../mail/mail.constants';
import type { SendInviteJobData } from '../mail/mail.processor';
import { MemberJoinedService } from '../notifications/member-joined.service';

const INVITE_TTL_DAYS = 7;
const INVALID_INVITE_MESSAGE = 'This invite link is invalid or has expired';

/**
 * Org-scoped invite links. Only the SHA-256 of each token is stored; the raw
 * link is returned once on creation (and emailed when an address is given).
 * New-user signup with the token lives in RegistrationService; existing users
 * accept via `POST /organizations/invites/accept`.
 */
@Injectable()
export class OrganizationInvitesService {
  private readonly logger = new Logger(OrganizationInvitesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
    private readonly memberJoined: MemberJoinedService,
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
            where: { email: input.email.toLowerCase() },
            select: { id: true },
          });
          if (existing) {
            const activeMembership = await tx.organizationMembership.findFirst({
              where: {
                organizationId,
                userId: existing.id,
                status: 'ACTIVE',
              },
              select: { id: true },
            });
            if (activeMembership) {
              throw new ConflictException(
                'This person is already a member of this organisation',
              );
            }
          }
        }

        let assignedCoachId: string | null = null;
        if (input.targetRole === 'MEMBER') {
          if (caller.role === 'COACH') {
            assignedCoachId = caller.id;
          } else if (input.coachId) {
            const coachMembership = await tx.organizationMembership.findFirst({
              where: {
                organizationId,
                userId: input.coachId,
                role: 'COACH',
                status: 'ACTIVE',
              },
              select: { userId: true },
            });
            if (!coachMembership) {
              throw new BadRequestException(
                'Selected coach is not an active coach in this organization',
              );
            }
            assignedCoachId = input.coachId;
          }
        }

        const invite = await tx.organizationInvite.create({
          data: {
            organizationId,
            tokenHash: hashToken(token),
            targetRole: input.targetRole,
            email: input.email ?? null,
            coachId: assignedCoachId,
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

  async accept(
    caller: User,
    sessionId: string | undefined,
    input: OrganizationInviteAcceptRequest,
  ): Promise<OrganizationInviteAcceptResponse> {
    const now = new Date();
    const tokenHash = hashToken(input.inviteToken);

    const membership = await this.prisma.$transaction(async (tx) => {
      // Looked up by unique token hash across orgs: caller may not belong yet.
      const invite = await tx.organizationInvite.findUnique({
        where: { tokenHash },
        include: { organization: { select: { status: true } } },
      });

      const isUsable =
        invite &&
        !invite.acceptedAt &&
        invite.expiresAt > now &&
        invite.organization.status === 'ACTIVE' &&
        (!invite.email ||
          invite.email.toLowerCase() === caller.email.toLowerCase());

      if (!isUsable) {
        throw new BadRequestException(INVALID_INVITE_MESSAGE);
      }

      const existingMembership = await tx.organizationMembership.findUnique({
        where: {
          userId_organizationId: {
            userId: caller.id,
            organizationId: invite.organizationId,
          },
        },
        select: { status: true },
      });
      if (existingMembership?.status === 'ACTIVE') {
        throw new ConflictException(
          'You are already a member of this organisation',
        );
      }

      const claimed = await tx.organizationInvite.updateMany({
        where: {
          id: invite.id,
          organizationId: invite.organizationId,
          acceptedAt: null,
        },
        data: { acceptedAt: now },
      });
      if (claimed.count === 0) {
        throw new BadRequestException(INVALID_INVITE_MESSAGE);
      }

      const acceptedMembership = await tx.organizationMembership.upsert({
        where: {
          userId_organizationId: {
            userId: caller.id,
            organizationId: invite.organizationId,
          },
        },
        update: {
          role: invite.targetRole,
          status: 'ACTIVE',
          joinedAt: now,
          leftAt: null,
        },
        create: {
          userId: caller.id,
          organizationId: invite.organizationId,
          role: invite.targetRole,
          status: 'ACTIVE',
          joinedAt: now,
        },
        select: userMembershipSelect,
      });

      if (invite.targetRole === 'MEMBER' && invite.coachId) {
        const coachActive = await tx.organizationMembership.findFirst({
          where: {
            organizationId: invite.organizationId,
            userId: invite.coachId,
            role: 'COACH',
            status: 'ACTIVE',
          },
          select: { userId: true },
        });
        if (coachActive) {
          await tx.coachMemberAssignment.upsert({
            where: {
              organizationId_coachId_memberId: {
                organizationId: invite.organizationId,
                coachId: invite.coachId,
                memberId: caller.id,
              },
            },
            update: { unassignedAt: null, assignedAt: now },
            create: {
              organizationId: invite.organizationId,
              coachId: invite.coachId,
              memberId: caller.id,
              assignedAt: now,
            },
          });
        }
      }

      return acceptedMembership;
    });

    if (sessionId) {
      await this.sessionService.setActiveOrganization(
        sessionId,
        membership.organizationId,
      );
    }

    this.logger.log(
      `User ${caller.id} accepted invite into organization ${membership.organizationId} as ${membership.role}`,
    );
    await this.memberJoined.announce(membership.organizationId, caller.id);

    const user = await this.authService.getCurrentUser({
      ...caller,
      organizationId: membership.organizationId,
      role: membership.role,
    });

    return { membership: toMembershipResponse(membership), user };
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
    coachId: invite.coachId,
    status,
    expiresAt: invite.expiresAt,
    acceptedAt: invite.acceptedAt,
    createdAt: invite.createdAt,
  };
}
