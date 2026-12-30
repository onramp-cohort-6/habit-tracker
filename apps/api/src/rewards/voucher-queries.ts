import type { Prisma } from '@repo/db';

/** Lets one transaction at a time give out or change this voucher. */
export async function lockVoucher(
  tx: Prisma.TransactionClient,
  voucherId: string,
): Promise<void> {
  const key = `voucher:${voucherId}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

/**
 * How many of each voucher are asked for or given. Members cannot read each
 * other's requests, so a database function counts them for the organization
 * of the transaction.
 */
export async function takenByVoucher(
  tx: Prisma.TransactionClient,
): Promise<Map<string, number>> {
  const rows = await tx.$queryRaw<
    { voucherId: string; taken: number }[]
  >`SELECT "voucherId", "taken" FROM "public".organization_vouchers_taken()`;
  return new Map(rows.map((row) => [row.voucherId, row.taken]));
}
