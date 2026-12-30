import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { randomBytes } from 'crypto';
import Redis from 'ioredis';
import { PrismaService } from '../database/prisma.service';
import { SESSION_TTL_SECONDS } from './session.constants';
import type { User, UserRole } from '@repo/db';

const SESSION_PREFIX = 'session:';

export interface SessionData {
  userId: string;
  activeOrganizationId: string | null;
  expiresAt: Date;
}

interface ActiveMembershipRef {
  organizationId: string;
  role: UserRole;
}

@Injectable()
export class SessionService implements OnModuleDestroy {
  private readonly logger = new Logger(SessionService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
  ) {}

  async onModuleDestroy() {
    await this.redis.quit();
  }

  /**
   * Resolves the default active membership for a user when creating a session
   * or falling back after leaving an organization.
   */
  async resolveDefaultActiveMembership(
    user: Pick<User, 'id' | 'role' | 'organizationId'>,
    preferredOrganizationId?: string | null,
  ): Promise<ActiveMembershipRef | null> {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { userId: user.id, status: 'ACTIVE' },
      select: {
        organizationId: true,
        role: true,
        joinedAt: true,
        organization: { select: { type: true } },
      },
      orderBy: { joinedAt: 'asc' },
    });

    if (memberships.length === 0) {
      return null;
    }

    if (preferredOrganizationId) {
      const preferred = memberships.find(
        (m) => m.organizationId === preferredOrganizationId,
      );
      if (preferred) {
        return {
          organizationId: preferred.organizationId,
          role: preferred.role,
        };
      }
    }

    if (user.role === 'SUPER_ADMIN' && !preferredOrganizationId) {
      return null;
    }

    if (user.organizationId) {
      const primary = memberships.find(
        (m) => m.organizationId === user.organizationId,
      );
      if (primary) {
        return { organizationId: primary.organizationId, role: primary.role };
      }
    }

    const personal = memberships.find(
      (m) => m.organization.type === 'PERSONAL',
    );
    const chosen = personal ?? memberships[0]!;
    return { organizationId: chosen.organizationId, role: chosen.role };
  }

  /**
   * Creates a new session in both DB and Redis
   */
  async createSession(
    userId: string,
    preferredOrganizationId?: string | null,
  ): Promise<string> {
    const sessionId = this.generateSessionId();
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, organizationId: true },
    });
    const activeMembership = user
      ? await this.resolveDefaultActiveMembership(user, preferredOrganizationId)
      : null;
    const activeOrganizationId = activeMembership?.organizationId ?? null;

    // Store in database (source of truth)
    await this.prisma.session.create({
      data: {
        id: sessionId,
        userId,
        activeOrganizationId,
        expiresAt,
      },
    });

    // Cache in Redis with TTL
    const sessionData: SessionData = {
      userId,
      activeOrganizationId,
      expiresAt,
    };
    await this.redis.setex(
      `${SESSION_PREFIX}${sessionId}`,
      SESSION_TTL_SECONDS,
      JSON.stringify(sessionData),
    );

    this.logger.log(`Session created for user ${userId}`);
    return sessionId;
  }

  /**
   * Validates a session and returns a new immutable user object scoped to the
   * session's active organization membership (organizationId + role).
   * Checks Redis first, falls back to DB on cache miss.
   */
  async validateSession(sessionId: string): Promise<User | null> {
    let userId: string;
    let activeOrganizationId: string | null = null;
    let expiresAt: Date;
    let user: User | null = null;

    // Try Redis first (fast path)
    const cachedSession = await this.redis.get(`${SESSION_PREFIX}${sessionId}`);

    if (cachedSession) {
      const sessionData = JSON.parse(cachedSession) as SessionData;
      expiresAt = new Date(sessionData.expiresAt);

      if (expiresAt < new Date()) {
        await this.deleteSession(sessionId);
        return null;
      }

      userId = sessionData.userId;
      activeOrganizationId = sessionData.activeOrganizationId ?? null;
      user = await this.prisma.user.findUnique({ where: { id: userId } });
    } else {
      // Cache miss - check database
      const dbSession = await this.prisma.session.findUnique({
        where: { id: sessionId },
        include: { user: true },
      });

      if (!dbSession) {
        return null;
      }

      if (dbSession.expiresAt < new Date()) {
        await this.deleteSession(sessionId);
        return null;
      }

      userId = dbSession.userId;
      activeOrganizationId = dbSession.activeOrganizationId;
      expiresAt = dbSession.expiresAt;
      user = dbSession.user;

      // Re-cache in Redis
      await this.cacheSession(sessionId, {
        userId,
        activeOrganizationId,
        expiresAt,
      });
    }

    if (!user) {
      return null;
    }

    // Platform SUPER_ADMIN has no active organization membership
    if (user.role === 'SUPER_ADMIN') {
      return { ...user, organizationId: null, role: 'SUPER_ADMIN' };
    }

    // Verify ACTIVE membership on every request so revocations/departures take effect immediately
    const activeMembership = activeOrganizationId
      ? await this.prisma.organizationMembership.findUnique({
          where: {
            userId_organizationId: {
              userId: user.id,
              organizationId: activeOrganizationId,
            },
          },
          select: { organizationId: true, role: true, status: true },
        })
      : null;

    if (activeMembership && activeMembership.status === 'ACTIVE') {
      return {
        ...user,
        organizationId: activeMembership.organizationId,
        role: activeMembership.role,
      };
    }

    // Active org missing or no longer ACTIVE: fall back and persist immediately
    const fallback = await this.resolveDefaultActiveMembership(user);
    const nextOrgId = fallback?.organizationId ?? null;

    if (nextOrgId !== activeOrganizationId) {
      await this.prisma.session.updateMany({
        where: { id: sessionId },
        data: { activeOrganizationId: nextOrgId },
      });
      await this.cacheSession(sessionId, {
        userId: user.id,
        activeOrganizationId: nextOrgId,
        expiresAt,
      });
    }

    if (!fallback) {
      return { ...user, organizationId: null };
    }

    return {
      ...user,
      organizationId: fallback.organizationId,
      role: fallback.role,
    };
  }

  /**
   * Updates the active organization on a session in both DB and Redis, preserving remaining TTL.
   */
  async setActiveOrganization(
    sessionId: string,
    activeOrganizationId: string | null,
  ): Promise<void> {
    const dbSession = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: { id: true, userId: true, expiresAt: true },
    });
    if (!dbSession) {
      return;
    }

    await this.prisma.session.update({
      where: { id: sessionId },
      data: { activeOrganizationId },
    });

    await this.cacheSession(sessionId, {
      userId: dbSession.userId,
      activeOrganizationId,
      expiresAt: dbSession.expiresAt,
    });
  }

  /**
   * Switches every session of `userId` that currently points to `leftOrganizationId`
   * to `fallbackOrganizationId` and invalidates their Redis cache entries immediately.
   */
  async switchUserSessionsFromOrganization(
    userId: string,
    leftOrganizationId: string,
    fallbackOrganizationId: string | null,
  ): Promise<void> {
    const affected = await this.prisma.session.findMany({
      where: { userId, activeOrganizationId: leftOrganizationId },
      select: { id: true },
    });

    if (affected.length === 0) {
      return;
    }

    await this.prisma.session.updateMany({
      where: { userId, activeOrganizationId: leftOrganizationId },
      data: { activeOrganizationId: fallbackOrganizationId },
    });

    const redisKeys = affected.map((s) => `${SESSION_PREFIX}${s.id}`);
    await this.redis.del(...redisKeys);

    this.logger.log(
      `Switched ${affected.length} session(s) for user ${userId} away from organization ${leftOrganizationId}`,
    );
  }

  /**
   * Deletes a session from both DB and Redis
   */
  async deleteSession(sessionId: string): Promise<void> {
    await Promise.all([
      // deleteMany is a no-op when the session is already gone
      this.prisma.session.deleteMany({ where: { id: sessionId } }),
      this.redis.del(`${SESSION_PREFIX}${sessionId}`),
    ]);

    // Never log the session ID: it is the credential
    this.logger.log('Session deleted');
  }

  /**
   * Deletes all sessions for a user (logout from all devices), except
   * `keepSessionId` when given (logout from all other devices)
   */
  async deleteAllUserSessions(
    userId: string,
    keepSessionId?: string,
  ): Promise<void> {
    const where = {
      userId,
      ...(keepSessionId ? { id: { not: keepSessionId } } : {}),
    };
    const sessions = await this.prisma.session.findMany({
      where,
      select: { id: true },
    });

    // Database first, so a request in between cannot cache the session again
    await this.prisma.session.deleteMany({ where });
    const redisKeys = sessions.map((s) => `${SESSION_PREFIX}${s.id}`);
    if (redisKeys.length > 0) {
      await this.redis.del(...redisKeys);
    }

    this.logger.log(`Sessions deleted for user ${userId}`);
  }

  private async cacheSession(
    sessionId: string,
    data: SessionData,
  ): Promise<void> {
    const remainingTtl = Math.floor(
      (data.expiresAt.getTime() - Date.now()) / 1000,
    );
    if (remainingTtl > 0) {
      await this.redis.setex(
        `${SESSION_PREFIX}${sessionId}`,
        remainingTtl,
        JSON.stringify(data),
      );
    }
  }

  /**
   * Generates a cryptographically secure session ID
   */
  private generateSessionId(): string {
    return randomBytes(32).toString('hex');
  }
}
