import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { User, Voucher, VoucherRequest } from '@repo/db';
import {
  voucherIconSchema,
  type CompanyRewards,
  type IsoDateString,
  type RewardState,
  type RewardVoucher,
  type RewardsResponse,
  type VoucherRequestResponse,
} from '@repo/contracts';
import { localDateFor } from '../dashboard';
import { PrismaService } from '../database/prisma.service';
import { fromDbDate, toUtcMidnight } from '../habits/habit-mapper';
import { PointsService } from './points.service';
import { lockVoucher, takenByVoucher } from './voucher-queries';

const MAX_REQUESTS_SHOWN = 50;

/** The member's side: balance, rewards and trading points for a voucher. */
@Injectable()
export class RewardsService {
  private readonly logger = new Logger(RewardsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly points: PointsService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  private todayFor(user: User): IsoDateString {
    return localDateFor(this.now(), user.timezone || 'UTC');
  }

  async getRewards(user: User): Promise<RewardsResponse> {
    const today = this.todayFor(user);
    const companies: CompanyRewards[] = [];
    for (const company of await this.companiesOf(user)) {
      companies.push(await this.companyRewards(user, company, today));
    }
    return { companies };
  }

  /** Companies where this person is a member. A personal space has no rewards. */
  private async companiesOf(
    user: User,
  ): Promise<{ id: string; name: string }[]> {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: {
        userId: user.id,
        role: 'MEMBER',
        status: 'ACTIVE',
        organization: { status: 'ACTIVE', type: { not: 'PERSONAL' } },
      },
      select: { organization: { select: { id: true, name: true } } },
      orderBy: { joinedAt: 'asc' },
    });
    return memberships.map((membership) => membership.organization);
  }

  private async companyRewards(
    user: User,
    company: { id: string; name: string },
    today: IsoDateString,
  ): Promise<CompanyRewards> {
    const organizationId = company.id;
    return this.prisma.withTenantContext(
      { id: user.id, organizationId, role: 'MEMBER' },
      async (tx) => {
        const settings = await tx.voucherSettings.findFirst({
          where: { organizationId },
          select: { isOn: true },
        });
        const isOn = settings?.isOn ?? true;
        const vouchers = isOn
          ? await tx.voucher.findMany({
              where: { organizationId, isOffered: true },
              orderBy: [{ points: 'asc' }, { createdAt: 'asc' }],
            })
          : [];
        const taken = await takenByVoucher(tx);
        const requests = await tx.voucherRequest.findMany({
          where: { organizationId, userId: user.id },
          orderBy: { createdAt: 'desc' },
          take: MAX_REQUESTS_SHOWN,
        });
        return {
          organizationId,
          organizationName: company.name,
          balance: await this.points.balance(tx, {
            organizationId,
            userId: user.id,
          }),
          isOn,
          vouchers: vouchers.map((voucher) =>
            toRewardVoucher(voucher, taken.get(voucher.id) ?? 0, today),
          ),
          requests: requests.map(toVoucherRequestResponse),
        };
      },
    );
  }

  /**
   * Trades points for a voucher. The points are taken now and come back if the
   * company declines. The two locks make sure nobody spends the same points
   * twice and two people never get the last voucher.
   */
  async requestVoucher(
    user: User,
    voucherId: string,
  ): Promise<VoucherRequestResponse> {
    const today = this.todayFor(user);
    const organizationId = await this.companyOfVoucher(user, voucherId);
    const owner = { organizationId, userId: user.id };

    const request = await this.prisma.withTenantContext(
      { id: user.id, organizationId, role: 'MEMBER' },
      async (tx) => {
        // Always in this order, so two requests can never wait for each other
        await this.points.lock(tx, owner);
        await lockVoucher(tx, voucherId);

        const settings = await tx.voucherSettings.findFirst({
          where: { organizationId },
          select: { isOn: true },
        });
        const voucher = await tx.voucher.findFirst({
          where: { id: voucherId, organizationId, isOffered: true },
        });
        if (!voucher || settings?.isOn === false) {
          throw new NotFoundException('This reward is not offered');
        }
        const taken = (await takenByVoucher(tx)).get(voucherId) ?? 0;
        const state = rewardState(voucher, taken, today);
        if (state !== 'OPEN') {
          throw new ConflictException(CLOSED_MESSAGES[state]);
        }
        const waiting = await tx.voucherRequest.count({
          where: { ...owner, voucherId, status: 'PENDING' },
        });
        if (waiting > 0) {
          throw new ConflictException(
            'You already asked for this reward. Wait for the answer first',
          );
        }
        if ((await this.points.balance(tx, owner)) < voucher.points) {
          throw new ConflictException('You do not have enough points yet');
        }

        const created = await tx.voucherRequest.create({
          data: {
            ...owner,
            voucherId,
            title: voucher.title,
            points: voucher.points,
            validDays: voucher.validDays,
          },
        });
        await tx.pointEntry.create({
          data: {
            ...owner,
            reason: 'VOUCHER_REQUEST',
            amount: -voucher.points,
            date: toUtcMidnight(today),
            requestId: created.id,
          },
        });
        return created;
      },
    );

    this.logger.log(`Voucher ${voucherId} was asked for (${request.id})`);
    return toVoucherRequestResponse(request);
  }

  private async companyOfVoucher(
    user: User,
    voucherId: string,
  ): Promise<string> {
    for (const { id: organizationId } of await this.companiesOf(user)) {
      const voucher = await this.prisma.withTenantContext(
        { id: user.id, organizationId, role: 'MEMBER' },
        (tx) =>
          tx.voucher.findFirst({
            where: { id: voucherId, organizationId },
            select: { id: true },
          }),
      );
      if (voucher) return organizationId;
    }
    throw new NotFoundException('This reward is not offered');
  }
}

const CLOSED_MESSAGES: Readonly<Record<Exclude<RewardState, 'OPEN'>, string>> =
  {
    SOON: 'This reward is not open yet',
    CLOSED: 'The last day for this reward has passed',
    GONE: 'There are none left of this reward',
  };

function rewardState(
  voucher: Pick<Voucher, 'opensOn' | 'closesOn' | 'stock'>,
  taken: number,
  today: IsoDateString,
): RewardState {
  if (today < fromDbDate(voucher.opensOn)) return 'SOON';
  if (voucher.closesOn && today > fromDbDate(voucher.closesOn)) return 'CLOSED';
  return taken >= voucher.stock ? 'GONE' : 'OPEN';
}

function toRewardVoucher(
  voucher: Voucher,
  taken: number,
  today: IsoDateString,
): RewardVoucher {
  return {
    id: voucher.id,
    title: voucher.title,
    description: voucher.description,
    icon: voucherIconSchema.catch('GIFT').parse(voucher.icon),
    points: voucher.points,
    opensOn: fromDbDate(voucher.opensOn),
    closesOn: voucher.closesOn ? fromDbDate(voucher.closesOn) : null,
    validDays: voucher.validDays,
    remaining: Math.max(0, voucher.stock - taken),
    state: rewardState(voucher, taken, today),
  };
}

function toVoucherRequestResponse(
  request: VoucherRequest,
): VoucherRequestResponse {
  return {
    id: request.id,
    voucherId: request.voucherId,
    title: request.title,
    points: request.points,
    status: request.status,
    code: request.code,
    expiresOn: request.expiresOn ? fromDbDate(request.expiresOn) : null,
    requestedAt: request.createdAt,
  };
}
