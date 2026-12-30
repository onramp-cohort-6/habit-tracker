import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { createDefaultLifeAreas, Prisma, type User } from '@repo/db';
import type {
  RegisterOrganizationRequest,
  RegisterRequest,
  RegisterResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { MemberJoinedService } from '../notifications/member-joined.service';
import { hashToken, uniqueSlug } from '../common';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';

const PERSONAL_WORKSPACE_NAME = 'Personal Workspace';
const DUPLICATE_EMAIL_MESSAGE = 'An account with this email already exists';
const INVALID_INVITE_MESSAGE = 'This invite link is invalid or has expired';

/**
 * Self-service signup. Each flow creates everything in one transaction, then
 * emails a link: a confirm link when a password was chosen, otherwise a magic
 * link. The account is confirmed when the link is used.
 */
@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly passwordService: PasswordService,
    private readonly rateLimit: AuthRateLimitService,
    private readonly memberJoined: MemberJoinedService,
  ) {}

  /**
   * POST /auth/register. Without an invite: a MEMBER who owns an ACTIVE
   * PERSONAL org. With an invite: a user in the inviting org, with the
   * invite's role.
   */
  async register(input: RegisterRequest): Promise<RegisterResponse> {
    const passwordHash = await this.prepareSignup(input);

    const user = await this.runSignupTransaction(async (tx) => {
      if (input.inviteToken) {
        return this.joinWithInvite(
          tx,
          input.name,
          input.email,
          input.inviteToken,
        );
      }
      return this.createPersonalWorkspace(tx, input.name, input.email);
    }, passwordHash);
    if (input.inviteToken && user.organizationId) {
      await this.memberJoined.announce(user.organizationId, user.id);
    }

    return this.sendSignupLink(user, passwordHash);
  }

  /**
   * POST /auth/register-organization. A PENDING org (a super admin approves it)
   * and its ORG_ADMIN.
   */
  async registerOrganization(
    input: RegisterOrganizationRequest,
  ): Promise<RegisterResponse> {
    const passwordHash = await this.prepareSignup(input);

    const user = await this.runSignupTransaction(async (tx) => {
      const admin = await tx.user.create({
        data: { name: input.name, email: input.email, role: 'ORG_ADMIN' },
      });
      const organization = await tx.organization.create({
        data: {
          name: input.organizationName,
          type: 'ORGANIZATION',
          status: 'PENDING',
          slug: uniqueSlug(input.organizationName),
          website: input.website || null,
          createdById: admin.id,
        },
      });
      await tx.user.update({
        where: { id: admin.id },
        data: { organizationId: organization.id },
      });
      await tx.organizationMembership.create({
        data: {
          userId: admin.id,
          organizationId: organization.id,
          role: 'ORG_ADMIN',
          status: 'ACTIVE',
        },
      });
      await createDefaultLifeAreas(tx, organization.id);

      this.logger.log(`Organization ${organization.id} registered (PENDING)`);
      return admin;
    }, passwordHash);

    return this.sendSignupLink(user, passwordHash);
  }

  private async createPersonalWorkspace(
    tx: Prisma.TransactionClient,
    name: string,
    email: string,
  ): Promise<User> {
    const user = await tx.user.create({
      data: { name, email, role: 'MEMBER' },
    });
    // Personal workspaces need no super admin approval
    const organization = await tx.organization.create({
      data: {
        name: PERSONAL_WORKSPACE_NAME,
        type: 'PERSONAL',
        status: 'ACTIVE',
        slug: uniqueSlug(name),
        createdById: user.id,
        approvedAt: new Date(),
      },
    });
    await tx.user.update({
      where: { id: user.id },
      data: { organizationId: organization.id },
    });
    await tx.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId: organization.id,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
    await createDefaultLifeAreas(tx, organization.id);

    this.logger.log(`Personal workspace ${organization.id} created`);
    return user;
  }

  private async joinWithInvite(
    tx: Prisma.TransactionClient,
    name: string,
    email: string,
    inviteToken: string,
  ): Promise<User> {
    const now = new Date();

    // The token itself identifies the organization: there is no caller org to
    // scope by on a public signup, and the hash is unique across all orgs.
    const invite = await tx.organizationInvite.findUnique({
      where: { tokenHash: hashToken(inviteToken) },
      include: { organization: { select: { status: true } } },
    });

    const isUsable =
      invite &&
      !invite.acceptedAt &&
      invite.expiresAt > now &&
      invite.organization.status === 'ACTIVE' &&
      (!invite.email || invite.email.toLowerCase() === email);

    if (!isUsable) {
      throw new BadRequestException(INVALID_INVITE_MESSAGE);
    }

    // Claim the invite atomically so two signups cannot both use it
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

    const created = await tx.user.create({
      data: {
        name,
        email,
        role: invite.targetRole,
        organizationId: invite.organizationId,
      },
    });
    await tx.organizationMembership.create({
      data: {
        userId: created.id,
        organizationId: invite.organizationId,
        role: invite.targetRole,
        status: 'ACTIVE',
      },
    });
    if (invite.targetRole === 'MEMBER' && invite.coachId) {
      await tx.coachMemberAssignment.upsert({
        where: {
          organizationId_coachId_memberId: {
            organizationId: invite.organizationId,
            coachId: invite.coachId,
            memberId: created.id,
          },
        },
        update: { unassignedAt: null, assignedAt: now },
        create: {
          organizationId: invite.organizationId,
          coachId: invite.coachId,
          memberId: created.id,
          assignedAt: now,
        },
      });
    }

    this.logger.log(
      `User joined organization ${invite.organizationId} as ${invite.targetRole}`,
    );
    return created;
  }

  /**
   * Checks everything that can refuse a signup before anything is written, and
   * returns the hash of the chosen password, if there is one.
   */
  private async prepareSignup(input: {
    email: string;
    password?: string;
  }): Promise<string | null> {
    await this.assertEmailIsFree(input.email);
    const passwordHash = input.password
      ? await this.passwordService.hashNewPassword(input.password, input.email)
      : null;
    await this.rateLimit.countEmail(input.email);
    return passwordHash;
  }

  private async sendSignupLink(
    user: User,
    passwordHash: string | null,
  ): Promise<RegisterResponse> {
    if (!passwordHash) {
      return this.authService.sendMagicLink(user.email);
    }
    await this.passwordService.sendLink(user, 'CONFIRM_EMAIL');
    return { success: true };
  }

  private async assertEmailIsFree(email: string): Promise<void> {
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(DUPLICATE_EMAIL_MESSAGE);
    }
  }

  /**
   * Runs the signup writes in one transaction. A concurrent signup with the
   * same email can pass assertEmailIsFree; the unique index then rejects it,
   * which is reported as the same 409.
   */
  private async runSignupTransaction(
    createAccount: (tx: Prisma.TransactionClient) => Promise<User>,
    passwordHash: string | null,
  ): Promise<User> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await createAccount(tx);
        if (passwordHash) {
          await tx.passwordCredential.create({
            data: { userId: user.id, hash: passwordHash },
          });
        }
        return user;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(DUPLICATE_EMAIL_MESSAGE);
      }
      throw error;
    }
  }
}
