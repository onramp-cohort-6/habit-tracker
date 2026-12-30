import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomInt } from 'crypto';
import type { Prisma, User, Voucher } from '@repo/db';
import {
  voucherIconSchema,
  type OrganizationVoucherListResponse,
  type OrganizationVoucherRequestListRequest,
  type OrganizationVoucherRequestListResponse,
  type OrganizationVoucherRequestResponse,
  type OrganizationVoucherResponse,
  type VoucherCreateRequest,
  type VoucherSettings,
  type VoucherUpdateRequest,
} from '@repo/contracts';
import { addDays, localDateFor } from '../dashboard';
import { PrismaService } from '../database/prisma.service';
import {
  fromDbDate,
  requireOrganizationId,
  toUtcMidnight,
} from '../habits/habit-mapper';
import { NotifierService } from '../notifications/notifier.service';
import { lockVoucher, takenByVoucher } from './voucher-queries';

const MAX_REQUESTS_SHOWN = 200;
// No 0/O and 1/I/L: people read these aloud
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const REQUEST_SELECT = {
  id: true,
  voucherId: true,
  title: true,
  status: true,
  createdAt: true,
  decidedAt: true,
  user: { select: { name: true } },
} satisfies Prisma.VoucherRequestSelect;
type RequestRow = Prisma.VoucherRequestGetPayload<{
  select: typeof REQUEST_SELECT;
}>;

/**
 * The company admin's side. It never reads points: the database would not
 * show them either.
 */
@Injectable()
export class OrganizationVouchersService {
  private readonly logger = new Logger(OrganizationVouchersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  async list(admin: User): Promise<OrganizationVoucherListResponse> {
    const organizationId = requireOrganizationId(admin);
    return this.prisma.withTenantContext(admin, async (tx) => {
      const settings = await tx.voucherSettings.findFirst({
        where: { organizationId },
        select: { isOn: true },
      });
      const vouchers = await tx.voucher.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
      });
      return {
        isOn: settings?.isOn ?? true,
        vouchers: await this.toResponses(tx, organizationId, vouchers),
      };
    });
  }

  async create(
    admin: User,
    { codes, opensOn, closesOn, ...input }: VoucherCreateRequest,
  ): Promise<OrganizationVoucherResponse> {
    const organizationId = requireOrganizationId(admin);
    const created = await this.prisma.withTenantContext(admin, async (tx) => {
      const voucher = await tx.voucher.create({
        data: {
          ...input,
          organizationId,
          opensOn: toUtcMidnight(opensOn),
          closesOn: closesOn ? toUtcMidnight(closesOn) : null,
        },
      });
      await this.addCodes(tx, voucher, codes);
      return (await this.toResponses(tx, organizationId, [voucher]))[0]!;
    });
    this.logger.log(`Voucher ${created.id} created by ${admin.id}`);
    return created;
  }

  async update(
    admin: User,
    voucherId: string,
    { addCodes, opensOn, closesOn, ...input }: VoucherUpdateRequest,
  ): Promise<OrganizationVoucherResponse> {
    const organizationId = requireOrganizationId(admin);
    return this.prisma.withTenantContext(admin, async (tx) => {
      await lockVoucher(tx, voucherId);
      const current = await tx.voucher.findFirst({
        where: { id: voucherId, organizationId },
      });
      if (!current) throw new NotFoundException('Voucher not found');

      const firstDay = opensOn ? toUtcMidnight(opensOn) : current.opensOn;
      const lastDay =
        closesOn === undefined
          ? current.closesOn
          : closesOn && toUtcMidnight(closesOn);
      if (lastDay && lastDay < firstDay) {
        throw new BadRequestException(
          'The last day cannot be before the first day',
        );
      }
      const taken = (await takenByVoucher(tx)).get(voucherId) ?? 0;
      if (input.stock !== undefined && input.stock < taken) {
        throw new BadRequestException(
          `${taken} are already asked for or given, so the number cannot be lower`,
        );
      }

      const voucher = await tx.voucher.update({
        where: { id: voucherId, organizationId },
        data: { ...input, opensOn: firstDay, closesOn: lastDay },
      });
      await this.addCodes(tx, voucher, addCodes ?? []);
      return (await this.toResponses(tx, organizationId, [voucher]))[0]!;
    });
  }

  async setSettings(
    admin: User,
    { isOn }: VoucherSettings,
  ): Promise<VoucherSettings> {
    const organizationId = requireOrganizationId(admin);
    await this.prisma.withTenantContext(admin, (tx) =>
      tx.voucherSettings.upsert({
        where: { organizationId },
        create: { organizationId, isOn },
        update: { isOn },
      }),
    );
    return { isOn };
  }

  async listRequests(
    admin: User,
    { status }: OrganizationVoucherRequestListRequest,
  ): Promise<OrganizationVoucherRequestListResponse> {
    const organizationId = requireOrganizationId(admin);
    const rows = await this.prisma.withTenantContext(admin, (tx) =>
      tx.voucherRequest.findMany({
        where: { organizationId, status },
        select: REQUEST_SELECT,
        orderBy: { createdAt: 'desc' },
        take: MAX_REQUESTS_SHOWN,
      }),
    );
    return { requests: rows.map(toRequestResponse) };
  }

  /** Gives the voucher a code: the company's next unused one, or a new one. */
  async approve(
    admin: User,
    requestId: string,
  ): Promise<OrganizationVoucherRequestResponse> {
    const organizationId = requireOrganizationId(admin);
    const { row, userId } = await this.prisma.withTenantContext(
      admin,
      async (tx) => {
        const request = await this.takePending(
          tx,
          organizationId,
          requestId,
          'APPROVED',
          admin.id,
        );
        await lockVoucher(tx, request.voucherId);
        const code = await this.nextCode(
          tx,
          organizationId,
          request.voucherId,
          requestId,
        );
        const today = localDateFor(this.now(), request.user.timezone || 'UTC');
        const row = await tx.voucherRequest.update({
          where: { id: requestId, organizationId },
          data: {
            code,
            expiresOn: toUtcMidnight(addDays(today, request.validDays)),
          },
          select: REQUEST_SELECT,
        });
        return { row, userId: request.userId };
      },
    );
    await this.notifier.notify({
      kind: 'VOUCHER',
      organizationId,
      userId,
      title: 'Your voucher is ready',
      body: row.title,
      link: '/rewards',
      eventKey: `voucher-request:${requestId}:approved`,
    });
    return toRequestResponse(row);
  }

  /** Says no, and gives the points back in the same transaction. */
  async decline(
    admin: User,
    requestId: string,
  ): Promise<OrganizationVoucherRequestResponse> {
    const organizationId = requireOrganizationId(admin);
    const { row, userId } = await this.prisma.withTenantContext(
      admin,
      async (tx) => {
        const request = await this.takePending(
          tx,
          organizationId,
          requestId,
          'DECLINED',
          admin.id,
        );
        const today = localDateFor(this.now(), request.user.timezone || 'UTC');
        // createMany does not read the line back, which an admin may not do
        await tx.pointEntry.createMany({
          data: [
            {
              organizationId,
              userId: request.userId,
              reason: 'VOUCHER_RETURNED',
              amount: request.points,
              date: toUtcMidnight(today),
              requestId,
            },
          ],
        });
        const row = await tx.voucherRequest.findFirstOrThrow({
          where: { id: requestId, organizationId },
          select: REQUEST_SELECT,
        });
        return { row, userId: request.userId };
      },
    );
    await this.notifier.notify({
      kind: 'VOUCHER',
      organizationId,
      userId,
      title: 'Your points are back',
      body: `The company could not give this reward now: ${row.title}`,
      link: '/rewards',
      eventKey: `voucher-request:${requestId}:declined`,
    });
    return toRequestResponse(row);
  }

  /** Answers a waiting request. Only the first of two answers gets through. */
  private async takePending(
    tx: Prisma.TransactionClient,
    organizationId: string,
    requestId: string,
    status: 'APPROVED' | 'DECLINED',
    decidedById: string,
  ) {
    const { count } = await tx.voucherRequest.updateMany({
      where: { id: requestId, organizationId, status: 'PENDING' },
      data: { status, decidedAt: this.now(), decidedById },
    });
    const request = await tx.voucherRequest.findFirst({
      where: { id: requestId, organizationId },
      select: {
        userId: true,
        voucherId: true,
        points: true,
        validDays: true,
        user: { select: { timezone: true } },
      },
    });
    if (!request) throw new NotFoundException('Request not found');
    if (count === 0) {
      throw new ConflictException('This request is already answered');
    }
    return request;
  }

  private async nextCode(
    tx: Prisma.TransactionClient,
    organizationId: string,
    voucherId: string,
    requestId: string,
  ): Promise<string> {
    const next = await tx.voucherCode.findFirst({
      where: { organizationId, voucherId, requestId: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    if (next) {
      await tx.voucherCode.update({
        where: { id: next.id, organizationId },
        data: { requestId },
      });
      return next.code;
    }
    // A made-up code would mean nothing to a partner that knows its own codes
    const ownCodes = await tx.voucherCode.count({
      where: { organizationId, voucherId },
    });
    if (ownCodes > 0) {
      throw new ConflictException(
        'All your codes for this reward are used. Add more codes first',
      );
    }
    return makeCode();
  }

  private async addCodes(
    tx: Prisma.TransactionClient,
    { id: voucherId, organizationId }: Voucher,
    codes: readonly string[],
  ): Promise<void> {
    if (codes.length === 0) return;
    const existing = await tx.voucherCode.findFirst({
      where: { organizationId, voucherId, code: { in: [...codes] } },
      select: { code: true },
    });
    if (existing) {
      throw new ConflictException(
        `The code ${existing.code} is already in this reward`,
      );
    }
    await tx.voucherCode.createMany({
      data: codes.map((code) => ({ organizationId, voucherId, code })),
    });
  }

  private async toResponses(
    tx: Prisma.TransactionClient,
    organizationId: string,
    vouchers: readonly Voucher[],
  ): Promise<OrganizationVoucherResponse[]> {
    const taken = await takenByVoucher(tx);
    const codes = await tx.voucherCode.groupBy({
      by: ['voucherId'],
      where: { organizationId, voucherId: { in: vouchers.map((v) => v.id) } },
      _count: { _all: true, requestId: true },
    });
    const codesLeft = new Map(
      codes.map((row) => [
        row.voucherId,
        row._count._all - row._count.requestId,
      ]),
    );
    return vouchers.map((voucher) => ({
      id: voucher.id,
      title: voucher.title,
      description: voucher.description,
      icon: voucherIconSchema.catch('GIFT').parse(voucher.icon),
      points: voucher.points,
      stock: voucher.stock,
      opensOn: fromDbDate(voucher.opensOn),
      closesOn: voucher.closesOn ? fromDbDate(voucher.closesOn) : null,
      validDays: voucher.validDays,
      isOffered: voucher.isOffered,
      remaining: Math.max(0, voucher.stock - (taken.get(voucher.id) ?? 0)),
      codesLeft: codesLeft.get(voucher.id) ?? null,
      createdAt: voucher.createdAt,
    }));
  }
}

/** For example "K7QM-3XRA-9TPD". */
function makeCode(): string {
  const part = () =>
    Array.from(
      { length: 4 },
      () => CODE_LETTERS[randomInt(CODE_LETTERS.length)],
    ).join('');
  return `${part()}-${part()}-${part()}`;
}

function toRequestResponse(
  row: RequestRow,
): OrganizationVoucherRequestResponse {
  return {
    id: row.id,
    voucherId: row.voucherId,
    title: row.title,
    memberName: row.user.name,
    status: row.status,
    requestedAt: row.createdAt,
    decidedAt: row.decidedAt,
  };
}
