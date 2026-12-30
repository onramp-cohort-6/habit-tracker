import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { randomBytes } from 'crypto';
import type { AuthTokenPurpose, Prisma, User } from '@repo/db';
import type {
  AuthSuccessResponse,
  LoginRequest,
  PasswordChangeRequest,
  PasswordResetRequest,
} from '@repo/contracts';
import { hashToken } from '../common';
import { PrismaService } from '../database/prisma.service';
import { MAIL_JOBS, MAIL_QUEUE } from '../mail/mail.constants';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { AuthService, type SignInResult } from './auth.service';
import { hashPassword, verifyPassword } from './password-hash';
import { isCommonPassword } from './password-policy';
import { SessionService } from './session.service';

const LINKS = {
  CONFIRM_EMAIL: {
    ttlMs: 24 * 60 * 60 * 1000,
    path: '/auth/confirm',
    job: MAIL_JOBS.SEND_CONFIRM_EMAIL,
  },
  RESET_PASSWORD: {
    ttlMs: 30 * 60 * 1000,
    path: '/auth/reset',
    job: MAIL_JOBS.SEND_PASSWORD_RESET,
  },
} as const satisfies Record<AuthTokenPurpose, unknown>;

const WRONG_LOGIN_MESSAGE = 'Wrong email or password';
const INVALID_LINK_MESSAGE = 'This link is invalid, used or expired';

/** Password sign-in, and the emailed links that confirm an email or reset it. */
@Injectable()
export class PasswordService {
  private readonly logger = new Logger(PasswordService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
    private readonly rateLimit: AuthRateLimitService,
    @InjectQueue(MAIL_QUEUE) private readonly mailQueue: Queue,
  ) {}

  /** Refuses common passwords, then hashes. Used by signup too. */
  async hashNewPassword(password: string, email: string): Promise<string> {
    if (isCommonPassword(password, email)) {
      throw new BadRequestException(
        'This password is too common. Try a sentence only you would write.',
      );
    }
    return hashPassword(password);
  }

  async login(input: LoginRequest, network: string): Promise<SignInResult> {
    await this.rateLimit.countPasswordTry(input.email, network);

    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      include: { passwordCredential: { select: { hash: true } } },
    });
    // Runs for an unknown email too, so both answers take equally long
    const isRight = await verifyPassword(
      input.password,
      user?.passwordCredential?.hash,
    );
    if (!user || !isRight) {
      throw new UnauthorizedException(WRONG_LOGIN_MESSAGE);
    }

    await this.rateLimit.clearPasswordTry(input.email, network);
    if (!user.isConfirmed) {
      throw new ForbiddenException(
        'Confirm your email first. We can send the link again.',
      );
    }

    return this.authService.signIn(user.id);
  }

  /** Emails a new confirm link to an unconfirmed account. */
  async resendConfirmEmail(email: string): Promise<AuthSuccessResponse> {
    await this.rateLimit.countEmail(email);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && !user.isConfirmed) {
      await this.sendLink(user, 'CONFIRM_EMAIL');
    }
    return { success: true };
  }

  async confirmEmail(token: string): Promise<SignInResult> {
    const userId = await this.prisma.$transaction(async (tx) => {
      const id = await this.claimToken(tx, token, 'CONFIRM_EMAIL');
      await tx.user.update({ where: { id }, data: { isConfirmed: true } });
      return id;
    });
    return this.authService.signIn(userId);
  }

  /** Also how a member who only used magic links gets a first password. */
  async forgotPassword(email: string): Promise<AuthSuccessResponse> {
    await this.rateLimit.countEmail(email);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user) {
      await this.sendLink(user, 'RESET_PASSWORD');
    }
    return { success: true };
  }

  async resetPassword(
    input: PasswordResetRequest,
  ): Promise<AuthSuccessResponse> {
    // Look the link up first: a refused password must not use it up
    const link = await this.prisma.authToken.findUnique({
      where: { tokenHash: hashToken(input.token) },
      select: { user: { select: { email: true } } },
    });
    if (!link) {
      throw new NotFoundException(INVALID_LINK_MESSAGE);
    }
    const hash = await this.hashNewPassword(input.password, link.user.email);

    const userId = await this.prisma.$transaction(async (tx) => {
      const id = await this.claimToken(tx, input.token, 'RESET_PASSWORD');
      const now = new Date();
      await tx.passwordCredential.upsert({
        where: { userId: id },
        create: { userId: id, hash },
        update: { hash, changedAt: now },
      });
      // The link reached the inbox, so the address is theirs
      await tx.user.update({ where: { id }, data: { isConfirmed: true } });
      await this.cancelOpenLinks(tx, id);
      return id;
    });

    await this.sessionService.deleteAllUserSessions(userId);
    this.logger.log(`Password reset for user ${userId}`);
    return { success: true };
  }

  async changePassword(
    caller: Pick<User, 'id' | 'email'>,
    input: PasswordChangeRequest,
    currentSessionId: string | undefined,
    network: string,
  ): Promise<AuthSuccessResponse> {
    const credential = await this.prisma.passwordCredential.findUnique({
      where: { userId: caller.id },
    });
    if (!credential) {
      throw new BadRequestException(
        'You have no password yet. Use "Forgot password" to make one.',
      );
    }

    await this.rateLimit.countPasswordTry(caller.email, network);
    if (!(await verifyPassword(input.currentPassword, credential.hash))) {
      // 400, not 401: the session is fine, only this field is wrong
      throw new BadRequestException('Your current password is wrong');
    }
    await this.rateLimit.clearPasswordTry(caller.email, network);

    const hash = await this.hashNewPassword(input.newPassword, caller.email);
    await this.prisma.$transaction(async (tx) => {
      await tx.passwordCredential.update({
        where: { userId: caller.id },
        data: { hash, changedAt: new Date() },
      });
      await this.cancelOpenLinks(tx, caller.id);
    });

    await this.sessionService.deleteAllUserSessions(
      caller.id,
      currentSessionId,
    );
    this.logger.log(`Password changed for user ${caller.id}`);
    return { success: true };
  }

  /** Emails a single-use link. A new link cancels the older ones. */
  async sendLink(
    user: Pick<User, 'id' | 'email' | 'name'>,
    purpose: AuthTokenPurpose,
  ): Promise<void> {
    const { ttlMs, path, job } = LINKS[purpose];
    const token = randomBytes(32).toString('hex');
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.authToken.updateMany({
        where: { userId: user.id, purpose, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.authToken.create({
        data: {
          userId: user.id,
          purpose,
          tokenHash: hashToken(token),
          expiresAt: new Date(now.getTime() + ttlMs),
        },
      }),
    ]);

    await this.mailQueue.add(job, {
      email: user.email,
      userName: user.name,
      url: `${process.env.APP_URL}${path}?token=${token}`,
    });
    this.logger.log(`${purpose} link queued for user ${user.id}`);
  }

  /**
   * Uses a link and returns its user. The conditions are part of the update,
   * so two requests with the same link cannot both succeed.
   */
  private async claimToken(
    tx: Prisma.TransactionClient,
    token: string,
    purpose: AuthTokenPurpose,
  ): Promise<string> {
    const now = new Date();
    const [claimed] = await tx.authToken.updateManyAndReturn({
      where: {
        tokenHash: hashToken(token),
        purpose,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
      select: { userId: true },
    });
    if (!claimed) {
      throw new NotFoundException(INVALID_LINK_MESSAGE);
    }
    return claimed.userId;
  }

  /** After a new password, no older emailed link may still open the account. */
  private async cancelOpenLinks(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    const open = {
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    };
    await tx.authToken.updateMany(open);
    await tx.magicLink.updateMany(open);
  }
}
