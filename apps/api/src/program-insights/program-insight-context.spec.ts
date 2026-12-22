import type {
  OrganizationDashboardResponse,
  OrganizationTrendPoint,
} from '@repo/contracts';
import { addDays } from '../dashboard/schedule';
import {
  buildProgramInsightContext,
  completionDelta,
} from './program-insight-context';

const AS_OF = '2026-12-20';

function trend(
  firstHalf: number,
  secondHalf: number,
): OrganizationTrendPoint[] {
  return Array.from({ length: 30 }, (_, i) => {
    const completedCount = i < 15 ? firstHalf : secondHalf;
    return {
      date: addDays(AS_OF, i - 29),
      completedCount,
      scheduledCount: 10,
      completionPercent: completedCount * 10,
    };
  });
}

function area(key: string | null, name: string, thisWeekPercent: number) {
  return {
    lifeAreaId: '55555555-5555-4555-8555-555555555555',
    key,
    name,
    colorHex: '#10B981',
    sortOrder: 0,
    thisWeekPercent,
    lastWeekPercent: 0,
  };
}

/** A k >= 5 dashboard full of identifying data the AI must never see. */
function dashboard(
  overrides: Partial<OrganizationDashboardResponse> = {},
): OrganizationDashboardResponse {
  return {
    asOfDate: AS_OF,
    totalMembers: 8,
    activeMembers: 6,
    participationRate: 75,
    previousParticipationRate: 62.5,
    participationDelta: 12.5,
    minimumParticipants: 5,
    suppressed: false,
    suppressionReason: null,
    averageScore: 58,
    mostImprovedArea: null,
    lifeAreas: [
      area('career', 'Career', 40),
      area('health', 'Health', 72.25),
      area('social', 'Social', 55),
      area('learning', 'Learning', 61),
    ],
    trend: trend(4, 6),
    scoreDistribution: [],
    sharedWithYou: [
      {
        userId: '66666666-6666-4666-8666-666666666666',
        name: 'Maya Secretname',
        sharedSince: '2026-12-01T00:00:00.000Z',
        overallScore: 80,
        lifeAreas: [],
      },
    ],
    ...overrides,
  };
}

describe('buildProgramInsightContext', () => {
  it('keeps only aggregate numbers for the 30-day window', () => {
    expect(buildProgramInsightContext(dashboard())).toEqual({
      periodStart: '2026-11-21',
      periodEnd: AS_OF,
      activeMemberCount: 6,
      participationRate: 75,
      areaCompletionRates: {
        career: 40,
        health: 72.3,
        social: 55,
        learning: 61,
      },
      completionDelta: 20,
    });
  });

  it('contains no names, emails, notes, habit titles or ids', () => {
    const context = buildProgramInsightContext(dashboard());
    const json = JSON.stringify(context);

    expect(Object.keys(context!).sort()).toEqual([
      'activeMemberCount',
      'areaCompletionRates',
      'completionDelta',
      'participationRate',
      'periodEnd',
      'periodStart',
    ]);
    expect(json).not.toMatch(/Secretname|Maya/);
    expect(json).not.toMatch(/@/);
    expect(json).not.toMatch(/name|title|note|email|userId/i);
    expect(json).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,
    );
  });

  it('refuses a suppressed (k < 5) dashboard', () => {
    expect(
      buildProgramInsightContext(
        dashboard({
          suppressed: true,
          activeMembers: 4,
          lifeAreas: null,
          trend: null,
        }),
      ),
    ).toBeNull();
  });

  it('ignores member-private areas and reports a missing default area as 0', () => {
    const context = buildProgramInsightContext(
      dashboard({
        lifeAreas: [area('health', 'Health', 50), area(null, 'Chess', 99)],
      }),
    );
    expect(context?.areaCompletionRates).toEqual({
      career: 0,
      health: 50,
      social: 0,
      learning: 0,
    });
  });
});

describe('completionDelta', () => {
  it('compares the newer half of the trend with the older half', () => {
    expect(completionDelta(trend(8, 5))).toBe(-30);
  });

  it('treats days with nothing scheduled as 0%', () => {
    expect(completionDelta([])).toBe(0);
  });
});
