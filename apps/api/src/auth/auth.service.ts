import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import * as crypto from 'crypto';
import type { User } from '@repo/db';
import { PrismaService } from '../database/prisma.service';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { SessionService } from './session.service';
import { MAIL_QUEUE, MAIL_JOBS } from '../mail/mail.constants';
import {
  sortMemberships,
  toUserResponse,
  userMembershipSelect,
  userOrganizationSelect,
} from './to-user-response';
import type {
  AccountSettingsUpdateRequest,
  UserResponse,
} from '@repo/contracts';

const MAGIC_LINK_EXPIRY_MINUTES = 15;

export interface SignInResult {
  sessionId: string;
  user: UserResponse;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessionService: SessionService,
    private readonly rateLimit: AuthRateLimitService,
    @InjectQueue(MAIL_QUEUE) private readonly mailQueue: Queue,
  ) {}

  /**
   * Request a magic link for the given email
   * Creates a magic link token and queues an email to be sent
   */
  async requestMagicLink(email: string): Promise<{ success: boolean }> {
    await this.rateLimit.countEmail(email.toLowerCase());
    return this.sendMagicLink(email);
  }

  /** The same without the email limit, for callers that already counted it. */
  async sendMagicLink(email: string): Promise<{ success: boolean }> {
    // Find user by email
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (!user) {
      // Don't reveal if user exists - still return success
      this.logger.warn('Magic link requested for an unknown email');
      return { success: true };
    }

    // Generate secure token
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(
      Date.now() + MAGIC_LINK_EXPIRY_MINUTES * 60 * 1000,
    );

    // Invalidate any existing magic links for this user
    await this.prisma.magicLink.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { usedAt: new Date() }, // Mark as used to invalidate
    });

    // Create new magic link
    await this.prisma.magicLink.create({
      data: {
        userId: user.id,
        token,
        expiresAt,
      },
    });

    // Build magic link URL
    const appUrl = process.env.APP_URL;
    const magicLinkUrl = `${appUrl}/auth/verify?token=${token}`;

    // Queue email
    await this.mailQueue.add(MAIL_JOBS.SEND_MAGIC_LINK, {
      email: user.email,
      magicLink: magicLinkUrl,
      userName: user.name,
    });

    this.logger.log(`Magic link queued for user ${user.id}`);
    return { success: true };
  }

  /**
   * Verify a magic link token and create a session
   * Returns the session ID on success
   */
  async verifyMagicLink(token: string): Promise<SignInResult> {
    // Find the magic link
    const magicLink = await this.prisma.magicLink.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!magicLink) {
      throw new NotFoundException('Invalid or expired magic link');
    }

    // Check if already used
    if (magicLink.usedAt) {
      throw new NotFoundException('This magic link has already been used');
    }

    // Check if expired
    if (magicLink.expiresAt < new Date()) {
      throw new NotFoundException('This magic link has expired');
    }

    // Claim the link. The usedAt condition makes this atomic, so two concurrent
    // requests with the same token cannot both create a session.
    const claimed = await this.prisma.magicLink.updateMany({
      where: { id: magicLink.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    if (claimed.count === 0) {
      throw new NotFoundException('This magic link has already been used');
    }

    // Confirm the email if it is not confirmed yet. The inbox owner may not be
    // the person who signed up with this address, so drop a password that was
    // chosen before anyone proved they own it.
    if (!magicLink.user.isConfirmed) {
      await this.prisma.$transaction([
        this.prisma.passwordCredential.deleteMany({
          where: { userId: magicLink.userId },
        }),
        this.prisma.user.update({
          where: { id: magicLink.userId },
          data: { isConfirmed: true },
        }),
      ]);
    }

    return this.signIn(magicLink.userId);
  }

  /**
   * Creates a session for a user whose identity is already proven, scoped to
   * their default active organization membership.
   */
  async signIn(userId: string): Promise<SignInResult> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    const sessionId = await this.sessionService.createSession(userId);
    const activeMembership =
      await this.sessionService.resolveDefaultActiveMembership(user);
    const scopedUser: User = activeMembership
      ? {
          ...user,
          organizationId: activeMembership.organizationId,
          role: activeMembership.role,
        }
      : user;

    this.logger.log(`User ${userId} signed in`);

    return {
      sessionId,
      user: await this.getCurrentUser(scopedUser),
    };
  }

  /**
   * The signed-in user scoped to their session's active organization, plus all
   * ACTIVE memberships, for GET /auth/me and workspace switches.
   */
  async getCurrentUser(caller: User): Promise<UserResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: caller.id },
      include: { organization: { select: userOrganizationSelect } },
    });

    if (caller.role === 'SUPER_ADMIN') {
      return toUserResponse({
        ...user,
        role: 'SUPER_ADMIN',
        organizationId: null,
        organization: null,
        memberships: [],
      });
    }

    const rawMemberships = await this.prisma.organizationMembership.findMany({
      where: { userId: caller.id, status: 'ACTIVE' },
      select: userMembershipSelect,
    });
    const memberships = sortMemberships(rawMemberships);
    const activeMembership = caller.organizationId
      ? memberships.find((m) => m.organizationId === caller.organizationId)
      : undefined;

    return toUserResponse({
      ...user,
      role: activeMembership?.role ?? caller.role,
      organizationId: activeMembership?.organizationId ?? caller.organizationId,
      organization: activeMembership?.organization ?? user.organization,
      memberships,
    });
  }

  /**
   * Update account-level settings (time zone, sidebar color) for any authenticated
   * user, including SUPER_ADMIN accounts without an organization.
   */
  async updateSettings(
    caller: User,
    body: AccountSettingsUpdateRequest,
  ): Promise<UserResponse> {
    await this.prisma.user.update({
      where: { id: caller.id },
      data: { timezone: body.timezone, sidebarColor: body.sidebarColor },
    });
    this.logger.log(`Updated settings for user ${caller.id}`);
    return this.getCurrentUser(caller);
  }

  /**
   * Logout user by deleting their session
   */
  async logout(sessionId: string): Promise<void> {
    await this.sessionService.deleteSession(sessionId);
  }
}
