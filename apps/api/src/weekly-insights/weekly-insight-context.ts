import {
  lifeAreaKeySchema,
  weeklyInsightPromptContextSchema,
  type WeeklyInsightPromptContext,
} from '@repo/contracts';
import { addDays } from '../dashboard/schedule';
import { weeklyAreaCompletion } from '../dashboard/score-calculator';
import { calculateStreak } from '../dashboard/streak-calculator';
import type { DashboardService } from '../dashboard/dashboard.service';

type MemberAnalytics = Awaited<
  ReturnType<DashboardService['getMemberAnalytics']>
>;

/** Explicit allowlist: no titles, notes, identifiers, names, or profile fields. */
export function buildWeeklyInsightContext(
  analytics: MemberAnalytics,
  weekStartDate: string,
): WeeklyInsightPromptContext {
  const { today, lifeAreaRows, analyticsHabits, analyticsCheckIns } = analytics;
  const areas = weeklyAreaCompletion(
    lifeAreaRows,
    analyticsHabits,
    analyticsCheckIns,
    today,
  );
  const rates: WeeklyInsightPromptContext['areaCompletionRates'] = {
    career: 0,
    health: 0,
    social: 0,
    learning: 0,
  };
  const available = lifeAreaKeySchema.options.filter((key) =>
    areas.some((area) => area.key === key),
  );
  for (const area of areas) {
    const key = lifeAreaKeySchema.safeParse(area.key);
    if (key.success) rates[key.data] = area.completionPercent;
  }
  const weakestLifeArea = (
    available.length ? available : lifeAreaKeySchema.options
  ).reduce((weakest, key) => (rates[key] < rates[weakest] ? key : weakest));
  const streaks = new Map<
    string,
    WeeklyInsightPromptContext['activeStreaks'][number]
  >();
  for (const habit of analyticsHabits.filter((item) => !item.isArchived)) {
    const key = lifeAreaKeySchema.safeParse(
      lifeAreaRows.find((area) => area.id === habit.lifeAreaId)?.key,
    );
    if (!key.success) continue;
    const streak = calculateStreak(habit, analyticsCheckIns, today);
    const group = `${key.data}-${streak.unit}`;
    if (streak.currentStreak > (streaks.get(group)?.count ?? 0)) {
      streaks.set(group, {
        lifeArea: key.data,
        count: streak.currentStreak,
        unit: streak.unit,
      });
    }
  }
  return weeklyInsightPromptContextSchema.parse({
    weekStartDate,
    periodStart: addDays(today, -6),
    periodEnd: today,
    areaCompletionRates: rates,
    weakestLifeArea,
    activeStreaks: [...streaks.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, streak]) => streak),
  });
}
