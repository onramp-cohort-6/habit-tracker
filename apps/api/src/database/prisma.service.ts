import {
  ForbiddenException,
  Injectable,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaClient, PrismaPg, type Prisma, type User } from '@repo/db';

/**
 * Database role that tenant-scoped transactions switch to. Row-Level
 * Security policies (migration `rls_policies`) apply to this role; the
 * connection user is a superuser and would otherwise bypass them.
 */
export const TENANT_DB_ROLE = 'cadence_app';

export type TenantContextUser = Pick<User, 'id' | 'organizationId' | 'role'>;

/**
 * Tenant context for background work, which has no signed-in user. It carries
 * no role, so it never gains a coach's or admin's access: it reaches the
 * organization's own rows, plus `userId`'s habits when the job is about them.
 */
export interface JobTenantContext {
  readonly id: string | null;
  readonly organizationId: string;
  readonly role: null;
}

export function jobTenantContext(
  organizationId: string,
  userId: string | null = null,
): JobTenantContext {
  return { id: userId, organizationId, role: null };
}

/**
 * Tenant context for one scheduled read of an organization's aggregates. The
 * `organization_dashboard_*` functions return org-wide aggregates (with names
 * suppressed) only to an `ORG_ADMIN`, with no user. Use it only for that read,
 * and only where the result goes through the k >= 5 rule; other jobs use
 * {@link jobTenantContext}.
 */
export interface AggregateTenantContext {
  readonly id: null;
  readonly organizationId: string;
  readonly role: 'ORG_ADMIN';
}

export function aggregateTenantContext(
  organizationId: string,
): AggregateTenantContext {
  return { id: null, organizationId, role: 'ORG_ADMIN' };
}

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
    user: TenantContextUser | JobTenantContext | AggregateTenantContext,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT
        set_config('app.current_organization_id', ${user.organizationId ?? ''}, true),
        set_config('app.current_user_id', ${user.id ?? ''}, true),
        set_config('app.current_role', ${user.role ?? ''}, true),
        set_config('app.member_cross_org_read', 'false', true)`;
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${TENANT_DB_ROLE}`);
      return fn(tx);
    });
  }

  /**
   * Runs `fn` for verified member cross-org self-reads (unified /today and
   * cross-org /goals). RLS permits SELECT only on rows owned by `user.id`
   * inside organizations where the caller holds an ACTIVE MEMBER membership
   * (and shared life areas of those orgs). All writes remain blocked because
   * INSERT/UPDATE/DELETE policies still require `app.current_organization_id`.
   */
  async withMemberCrossOrgContext<T>(
    user: Pick<User, 'id' | 'role'>,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (user.role !== 'MEMBER') {
      throw new ForbiddenException(
        'Cross-organization self-read is available to members only',
      );
    }
    return this.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT
        set_config('app.current_organization_id', '', true),
        set_config('app.current_user_id', ${user.id}, true),
        set_config('app.current_role', 'MEMBER', true),
        set_config('app.member_cross_org_read', 'true', true)`;
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${TENANT_DB_ROLE}`);
      return fn(tx);
    });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
