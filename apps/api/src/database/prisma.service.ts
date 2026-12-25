import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, PrismaPg, type Prisma, type User } from '@repo/db';

/**
 * Database role that tenant-scoped transactions switch to. Row-Level
 * Security policies (migration `rls_policies`) apply to this role; the
 * connection user is a superuser and would otherwise bypass them.
 */
export const TENANT_DB_ROLE = 'cadence_app';

export type TenantContextUser = Pick<User, 'id' | 'organizationId' | 'role'>;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL,
    });

    super({
      adapter,
    });
  }

  /**
   * Runs `fn` in an interactive transaction where Postgres RLS is enforced
   * for `user`: the tenant settings are transaction-local, and the
   * transaction runs as {@link TENANT_DB_ROLE}, so a query that forgets its
   * `organizationId` filter still cannot see another tenant's rows.
   */
  async withTenantContext<T>(
    user: TenantContextUser,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT
        set_config('app.current_organization_id', ${user.organizationId ?? ''}, true),
        set_config('app.current_user_id', ${user.id}, true),
        set_config('app.current_role', ${user.role}, true)`;
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${TENANT_DB_ROLE}`);
      return fn(tx);
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
