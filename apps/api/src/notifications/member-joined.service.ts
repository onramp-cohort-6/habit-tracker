import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { NotifierService } from './notifier.service';

/** Tells the right staff that somebody accepted an invite. */
@Injectable()
export class MemberJoinedService {
  private readonly logger = new Logger(MemberJoinedService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
  ) {}

  /**
   * Goes to the member's coach. Without a coach it goes to the admins, who can
   * give them one. Call it after the membership is committed. Never throws.
   *
   * Runs outside the tenant role: the new member may not read who the staff
   * are, and at signup there is no signed-in user yet.
   */
  async announce(organizationId: string, memberId: string): Promise<void> {
    try {
      const membership = await this.prisma.organizationMembership.findFirst({
        where: {
          organizationId,
          userId: memberId,
          role: 'MEMBER',
          status: 'ACTIVE',
        },
        select: {
          joinedAt: true,
          user: { select: { name: true } },
          memberAssignments: {
            where: { organizationId, unassignedAt: null },
            select: { coachId: true },
          },
        },
      });
      if (!membership) return; // Coaches join too, but this is about members

      const news = {
        kind: 'MEMBER_JOINED',
        organizationId,
        title: `${membership.user.name} joined`,
        eventKey: `joined:${memberId}:${membership.joinedAt.toISOString()}`,
      } as const;

      const coachIds = membership.memberAssignments.map((a) => a.coachId);
      if (coachIds.length > 0) {
        await this.notifier.notify(
          ...coachIds.map((userId) => ({
            ...news,
            userId,
            body: 'Say hello, and give them a first goal.',
            link: `/coach/members/${memberId}`,
          })),
        );
        return;
      }

      const admins = await this.prisma.organizationMembership.findMany({
        where: { organizationId, role: 'ORG_ADMIN', status: 'ACTIVE' },
        select: { userId: true },
      });
      await this.notifier.notify(
        ...admins.map(({ userId }) => ({
          ...news,
          userId,
          body: 'They have no coach yet. You can choose one.',
          link: '/coach/members',
        })),
      );
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      this.logger.warn(`Could not announce a new member: ${message}`);
    }
  }
}
