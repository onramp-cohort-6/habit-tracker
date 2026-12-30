import { Injectable, Logger } from '@nestjs/common';
import type { IsoDateString } from '@repo/contracts';
import {
  addDays,
  isoWeekStartOf,
  isScheduledOn,
  localDateFor,
} from '../dashboard';
import { PrismaService } from '../database/prisma.service';
import {
  fromDbDate,
  toAnalyticsHabit,
  toUtcMidnight,
} from '../habits/habit-mapper';
import { localMinutes, minutesSince } from './local-time';
import { NotifierService } from './notifier.service';

const PAGE_SIZE = 200;

/**
 * The check runs every 15 minutes. Twice that covers one missed check, and
 * still never sends a morning reminder in the evening after a long stop.
 */
const REMINDER_WINDOW_MINUTES = 30;

@Injectable()
export class DailyRemindersService {
  private readonly logger = new Logger(DailyRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: NotifierService,
  ) {}

  /** Reminds everyone whose chosen time has just come and has open habits. */
  async sendDue(now: Date): Promise<number> {
    let sent = 0;
    let cursor: string | undefined;
    do {
      // Outside the tenant role on purpose: one read across every
      // organization, like the habit adjustment sweep. The message itself is
      // then saved within the person's own organization.
      const page = await this.prisma.notificationPreference.findMany({
        where: {
          reminderAt: { not: null },
          membership: { role: 'MEMBER', status: 'ACTIVE' },
          organization: { status: 'ACTIVE' },
        },
        select: {
          id: true,
          userId: true,
          organizationId: true,
          reminderAt: true,
          user: { select: { timezone: true } },
        },
        orderBy: { id: 'asc' },
        take: PAGE_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      for (const row of page) {
        const timezone = row.user.timezone || 'UTC';
        const nowMinutes = localMinutes(now, timezone);
        const late = minutesSince(row.reminderAt!, nowMinutes);
        if (late >= REMINDER_WINDOW_MINUTES) continue;

        // 23:50 can be checked at 00:00: it still belongs to the day before
        const today = localDateFor(now, timezone);
        const date = late > nowMinutes ? addDays(today, -1) : today;
        const open = await this.countOpenHabits(
          row.userId,
          row.organizationId,
          date,
        );
        if (open === 0) continue;

        await this.notifier.notify({
          kind: 'DAILY_REMINDER',
          organizationId: row.organizationId,
          userId: row.userId,
          title:
            open === 1
              ? 'One habit is still open today'
              : `${open} habits are still open today`,
          body: 'Any size counts. A small step keeps the day.',
          link: '/today',
          eventKey: date,
        });
        sent++;
      }
      cursor = page.length === PAGE_SIZE ? page.at(-1)!.id : undefined;
    } while (cursor);

    if (sent > 0) this.logger.log(`Queued ${sent} daily reminders`);
    return sent;
  }

  /** Planned for the day, with nothing recorded and the week not yet done. */
  private async countOpenHabits(
    userId: string,
    organizationId: string,
    date: IsoDateString,
  ): Promise<number> {
    const habits = await this.prisma.habit.findMany({
      where: { userId, organizationId, isArchived: false },
      select: {
        id: true,
        lifeAreaId: true,
        isArchived: true,
        frequencyType: true,
        frequencyConfig: true,
        checkIns: {
          where: {
            checkInDate: {
              gte: toUtcMidnight(isoWeekStartOf(date)),
              lte: toUtcMidnight(date),
            },
          },
          select: { checkInDate: true, status: true },
        },
      },
    });

    return habits.filter((row) => {
      const habit = toAnalyticsHabit(row);
      if (!isScheduledOn(habit, date)) return false;
      if (row.checkIns.some((c) => fromDbDate(c.checkInDate) === date)) {
        return false;
      }
      const doneThisWeek = row.checkIns.filter(
        (c) => c.status === 'COMPLETED',
      ).length;
      return (
        habit.frequencyType !== 'X_PER_WEEK' ||
        doneThisWeek < habit.frequencyConfig.target
      );
    }).length;
  }
}
