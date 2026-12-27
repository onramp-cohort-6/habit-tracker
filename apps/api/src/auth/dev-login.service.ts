import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { DevAccountResponse, UserResponse } from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { SessionService } from './session.service';
import {
  sortMemberships,
  toUserResponse,
  userMembershipSelect,
  userOrganizationSelect,
} from './to-user-response';

// Reserved demo domains (RFC 2606). Nobody can own a real inbox on them, so the
// shortcut can never sign in as a real person, even when it is switched on.
const DEMO_EMAIL_SUFFIXES = [
  '@example.com',
  '.example.com',
  '@bootcamp-starter.local',
];

export const isDemoEmail = (email: string): boolean =>
  DEMO_EMAIL_SUFFIXES.some((suffix) => email.toLowerCase().endsWith(suffix));

/** True only when DEV_LOGIN_ENABLED=true and the server is not in production. */
export const isDevLoginEnabled = (): boolean =>
  process.env.DEV_LOGIN_ENABLED === 'true' &&
  process.env.NODE_ENV !== 'production';

/**
 * Development-only quick sign-in for seeded demo accounts, so local testing
 * does not need a trip through Mailpit. Every route 404s unless enabled.
 */
@Injectable()
export class DevLoginService {
  private readonly logger = new Logger(DevLoginService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessionService: SessionService,
  ) {}

  async listAccounts(): Promise<DevAccountResponse[]> {
    this.assertEnabled();

    const users = await this.prisma.user.findMany({
      where: {
        OR: DEMO_EMAIL_SUFFIXES.map((suffix) => ({
          email: { endsWith: suffix },
        })),
      },
      select: {
        email: true,
        name: true,
        role: true,
        organization: { select: userOrganizationSelect },
      },
      orderBy: [{ role: 'asc' }, { email: 'asc' }],
    });

    return users;
  }

  async login(
    email: string,
  ): Promise<{ sessionId: string; user: UserResponse }> {
    this.assertEnabled();

    const user = isDemoEmail(email)
      ? await this.prisma.user.findUnique({
          where: { email },
          include: { organization: { select: userOrganizationSelect } },
        })
      : null;

    if (!user) {
      throw new NotFoundException('No demo account with that email');
    }

    const sessionId = await this.sessionService.createSession(user.id);
    const activeMembership =
      await this.sessionService.resolveDefaultActiveMembership(user);
    const rawMemberships =
      user.role === 'SUPER_ADMIN'
        ? []
        : await this.prisma.organizationMembership.findMany({
            where: { userId: user.id, status: 'ACTIVE' },
            select: userMembershipSelect,
          });
    const memberships = sortMemberships(rawMemberships);
    const active = activeMembership
      ? memberships.find(
          (m) => m.organizationId === activeMembership.organizationId,
        )
      : undefined;

    this.logger.warn(`Dev quick sign-in used for user ${user.id}`);

    return {
      sessionId,
      user: toUserResponse({
        ...user,
        role: active?.role ?? user.role,
        organizationId: active?.organizationId ?? user.organizationId,
        organization: active?.organization ?? user.organization,
        memberships,
      }),
    };
  }

  private assertEnabled(): void {
    if (!isDevLoginEnabled()) {
      throw new NotFoundException();
    }
  }
}
