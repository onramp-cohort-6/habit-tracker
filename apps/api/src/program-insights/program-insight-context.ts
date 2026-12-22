import {
  lifeAreaKeySchema,
  programInsightPromptContextSchema,
  type OrganizationDashboardResponse,
  type OrganizationTrendPoint,
  type ProgramInsightPromptContext,
} from '@repo/contracts';
import { addDays } from '../dashboard/schedule';

/** Days covered by an insight, matching the F5 trendline. */
export const PROGRAM_INSIGHT_PERIOD_DAYS = 30;

/**
 * Turns the F5 organisation aggregates into the AI prompt context. Only
 * counts and percentages are copied: `sharedWithYou` (the one named list)
 * and every id, name and colour stay behind. Returns null when the
 * dashboard is suppressed (fewer than k active members).
 */
export function buildProgramInsightContext(
  dashboard: OrganizationDashboardResponse,
): ProgramInsightPromptContext | null {
  if (dashboard.suppressed || !dashboard.lifeAreas || !dashboard.trend) {
    return null;
  }

  const lifeAreas = dashboard.lifeAreas;
  const areaCompletionRates = Object.fromEntries(
    lifeAreaKeySchema.options.map((key) => [
      key,
      round(lifeAreas.find((area) => area.key === key)?.thisWeekPercent ?? 0),
    ]),
  ) as ProgramInsightPromptContext['areaCompletionRates'];

  return programInsightPromptContextSchema.parse({
    periodStart: addDays(
      dashboard.asOfDate,
      -(PROGRAM_INSIGHT_PERIOD_DAYS - 1),
    ),
    periodEnd: dashboard.asOfDate,
    activeMemberCount: dashboard.activeMembers,
    participationRate: round(dashboard.participationRate),
    areaCompletionRates,
    completionDelta: completionDelta(dashboard.trend),
  });
}

/** Pooled completion of the newer half of the trend minus the older half. */
export function completionDelta(trend: readonly OrganizationTrendPoint[]) {
  const middle = Math.floor(trend.length / 2);
  return round(
    pooledPercent(trend.slice(middle)) - pooledPercent(trend.slice(0, middle)),
  );
}

function pooledPercent(points: readonly OrganizationTrendPoint[]): number {
  const scheduled = points.reduce((sum, p) => sum + p.scheduledCount, 0);
  const completed = points.reduce((sum, p) => sum + p.completedCount, 0);
  return scheduled === 0 ? 0 : (completed / scheduled) * 100;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
