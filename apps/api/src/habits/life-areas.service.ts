import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type User } from '@repo/db';
import type {
  LifeAreaArchiveRequest,
  LifeAreaCreateRequest,
  LifeAreaListRequest,
  LifeAreaListResponse,
  LifeAreaResponse,
} from '@repo/contracts';
import { PrismaService } from '../database/prisma.service';
import { requireOrganizationId } from './habit-mapper';

/**
 * The organization's shared life areas, plus the private ones each member adds.
 * Private areas are archived, never deleted, so their habits keep their history.
 */
@Injectable()
export class LifeAreasService {
  private readonly logger = new Logger(LifeAreasService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list(
    user: User,
    { archived }: LifeAreaListRequest,
  ): Promise<LifeAreaListResponse> {
    const organizationId = requireOrganizationId(user);

    const lifeAreas = await this.prisma.withTenantContext(user, (tx) =>
      tx.lifeArea.findMany({
        where: {
          organizationId,
          isArchived: archived,
          OR: [{ userId: null }, { userId: user.id }],
        },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    );

    return { lifeAreas };
  }

  async create(
    user: User,
    input: LifeAreaCreateRequest,
  ): Promise<LifeAreaResponse> {
    const organizationId = requireOrganizationId(user);

    try {
      const created = await this.prisma.withTenantContext(user, async (tx) => {
        const visible = await tx.lifeArea.findMany({
          where: {
            organizationId,
            OR: [{ userId: null }, { userId: user.id }],
          },
          select: { name: true, isArchived: true, sortOrder: true },
        });
        const sameName = visible.find(
          (area) => toComparable(area.name) === toComparable(input.name),
        );
        if (sameName) {
          throw new ConflictException(
            sameName.isArchived
              ? `You archived a life area called "${sameName.name}". Restore it instead.`
              : duplicateMessage(sameName.name),
          );
        }

        return tx.lifeArea.create({
          data: {
            organizationId,
            userId: user.id,
            name: input.name,
            colorHex: input.colorHex,
            sortOrder: Math.max(0, ...visible.map((a) => a.sortOrder)) + 1,
          },
        });
      });
      this.logger.log(`Created life area ${created.id} for user ${user.id}`);
      return created;
    } catch (error) {
      // Two identical requests at once: the unique index rejects the second
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(duplicateMessage(input.name));
      }
      throw error;
    }
  }

  async setArchived(
    user: User,
    lifeAreaId: string,
    { isArchived }: LifeAreaArchiveRequest,
  ): Promise<LifeAreaResponse> {
    const organizationId = requireOrganizationId(user);

    const updated = await this.prisma.withTenantContext(user, async (tx) => {
      const area = await tx.lifeArea.findFirst({
        where: {
          id: lifeAreaId,
          organizationId,
          OR: [{ userId: null }, { userId: user.id }],
        },
        select: { userId: true },
      });
      if (!area) {
        throw new NotFoundException('Life area not found');
      }
      if (area.userId === null) {
        throw new ForbiddenException(
          'Shared life areas cannot be archived, only the ones you added',
        );
      }
      return tx.lifeArea.update({
        where: { id: lifeAreaId, organizationId, userId: user.id },
        data: { isArchived },
      });
    });

    this.logger.log(
      `${isArchived ? 'Archived' : 'Restored'} life area ${updated.id} for user ${user.id}`,
    );
    return updated;
  }
}

function toComparable(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

function duplicateMessage(name: string): string {
  return `You already have a life area called "${name}"`;
}
