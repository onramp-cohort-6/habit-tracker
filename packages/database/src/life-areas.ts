import type { Prisma, PrismaClient } from './generated/prisma/client';

/**
 * The four life areas every new organization (PERSONAL or ORGANIZATION) starts
 * with. They are shared by the whole organization (userId is null); areas a
 * member adds themselves carry their userId and no key.
 */
export const DEFAULT_LIFE_AREAS = [
  { key: 'career', name: 'Career', colorHex: '#3B82F6', sortOrder: 1 },
  { key: 'health', name: 'Health', colorHex: '#10B981', sortOrder: 2 },
  { key: 'social', name: 'Social', colorHex: '#F59E0B', sortOrder: 3 },
  { key: 'learning', name: 'Learning', colorHex: '#8B5CF6', sortOrder: 4 },
] as const;

/**
 * Creates the default life areas for an organization. Safe to call more than
 * once: areas that already exist (same organization + key) are left alone.
 * Pass the transaction client when creating the organization in a transaction.
 */
export async function createDefaultLifeAreas(
  tx: Prisma.TransactionClient | PrismaClient,
  organizationId: string,
): Promise<void> {
  await tx.lifeArea.createMany({
    data: DEFAULT_LIFE_AREAS.map((area) => ({
      ...area,
      organizationId,
      isDefault: true,
    })),
    skipDuplicates: true,
  });
}
