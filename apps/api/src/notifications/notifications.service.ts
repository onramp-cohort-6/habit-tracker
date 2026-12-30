import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, User } from '@repo/db';
import type {
  NotificationListRequest,
  NotificationListResponse,
  NotificationPreferencesResponse,
  NotificationPreferencesUpdateRequest,
  NotificationResponse,
  NotificationUnreadCountResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { requireOrganizationId } from '../habits/habit-mapper';
import {
  toNotificationResponse,
  toPreferencesResponse,
} from './notification-mapper';

const MAX_MISSED = 50;

/** What a person reads and sets. Sending is in NotificationDeliveryService. */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The organizations whose news this person sees now. A member sees all the
   * organizations where they are a member, like on Today, so a coach's goal
   * shows in the personal space too. Staff see only the one they work in.
   */
  async visibleOrganizationIds(user: User): Promise<string[]> {
    if (user.role !== 'MEMBER') {
      return user.organizationId ? [user.organizationId] : [];
    }
    const memberships = await this.prisma.organizationMembership.findMany({
      where: {
        userId: user.id,
        role: 'MEMBER',
        status: 'ACTIVE',
        organization: { status: 'ACTIVE' },
      },
      select: { organizationId: true },
      orderBy: { organizationId: 'asc' },
    });
    return memberships.map((membership) => membership.organizationId);
  }

  async list(
    user: User,
    query: NotificationListRequest,
  ): Promise<NotificationListResponse> {
    const mine = await this.ownRows(user);
    const rows = await this.read(user, (tx) =>
      tx.notification.findMany({
        where: {
          ...mine,
          ...(query.kind ? { kind: { in: query.kind } } : {}),
          ...(query.unread ? { readAt: null } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        // One more than asked, to know if there is a next page
        take: query.limit + 1,
      }),
    );
    const page = rows.slice(0, query.limit);
    return {
      notifications: page.map(toNotificationResponse),
      nextCursor: rows.length > query.limit ? page.at(-1)!.id : null,
    };
  }

  /** What arrived after the last one the browser got, oldest first. */
  async listMissed(
    user: User,
    lastId: string,
  ): Promise<NotificationResponse[]> {
    const mine = await this.ownRows(user);
    const rows = await this.read(user, async (tx) => {
      const last = await tx.notification.findFirst({
        where: { ...mine, id: lastId },
        select: { createdAt: true },
      });
      if (!last) return [];
      return tx.notification.findMany({
        where: {
          ...mine,
          createdAt: { gte: last.createdAt },
          id: { not: lastId },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: MAX_MISSED,
      });
    });
    return rows.reverse().map(toNotificationResponse);
  }

  async countUnread(user: User): Promise<NotificationUnreadCountResponse> {
    const mine = await this.ownRows(user);
    const unreadCount = await this.read(user, (tx) =>
      tx.notification.count({ where: { ...mine, readAt: null } }),
    );
    return { unreadCount };
  }

  async markRead(user: User, id: string): Promise<NotificationResponse> {
    const mine = await this.ownRows(user);
    const row = await this.read(user, (tx) =>
      tx.notification.findFirst({ where: { ...mine, id } }),
    );
    if (!row) {
      throw new NotFoundException('Notification not found');
    }
    if (row.readAt) return toNotificationResponse(row);

    const updated = await this.prisma.withTenantContext(
      { ...user, organizationId: row.organizationId },
      (tx) =>
        tx.notification.update({
          where: {
            id,
            organizationId: row.organizationId,
            userId: user.id,
          },
          data: { readAt: new Date() },
        }),
    );
    return toNotificationResponse(updated);
  }

  async markAllRead(user: User): Promise<NotificationUnreadCountResponse> {
    const readAt = new Date();
    // The database allows a write in one organization at a time
    for (const organizationId of await this.visibleOrganizationIds(user)) {
      await this.prisma.withTenantContext({ ...user, organizationId }, (tx) =>
        tx.notification.updateMany({
          where: { organizationId, userId: user.id, readAt: null },
          data: { readAt },
        }),
      );
    }
    return this.countUnread(user);
  }

  async getPreferences(user: User): Promise<NotificationPreferencesResponse> {
    const organizationId = requireOrganizationId(user);
    const row = await this.prisma.withTenantContext(user, (tx) =>
      tx.notificationPreference.findFirst({
        where: { organizationId, userId: user.id },
      }),
    );
    return toPreferencesResponse(row);
  }

  async setPreferences(
    user: User,
    input: NotificationPreferencesUpdateRequest,
  ): Promise<NotificationPreferencesResponse> {
    const scope = {
      organizationId: requireOrganizationId(user),
      userId: user.id,
    };
    const row = await this.prisma.withTenantContext(user, (tx) =>
      tx.notificationPreference.upsert({
        where: { userId_organizationId: scope },
        create: { ...scope, ...input },
        update: input,
      }),
    );
    return toPreferencesResponse(row);
  }

  private async ownRows(user: User) {
    return {
      userId: user.id,
      organizationId: { in: await this.visibleOrganizationIds(user) },
    };
  }

  private read<T>(
    user: User,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return user.role === 'MEMBER'
      ? this.prisma.withMemberCrossOrgContext(user, fn)
      : this.prisma.withTenantContext(user, fn);
  }
}
