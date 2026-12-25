import { z } from 'zod';
import { dateSchema, isoDateStringSchema } from '../common';

const percentSchema = z.number().min(0).max(100);

/** Org-wide completion for one shared life area, this week vs. last week. */
export const organizationLifeAreaTrendSchema = z.object({
  lifeAreaId: z.uuid(),
  key: z.string().nullable(),
  name: z.string(),
  colorHex: z.string(),
  sortOrder: z.number().int(),
  thisWeekPercent: percentSchema,
  lastWeekPercent: percentSchema,
});
export type OrganizationLifeAreaTrend = z.infer<
  typeof organizationLifeAreaTrendSchema
>;

export const mostImprovedAreaSchema = z.object({
  lifeAreaId: z.uuid(),
  key: z.string().nullable(),
  name: z.string(),
  colorHex: z.string(),
  /** Percentage points gained vs. last week (always > 0). */
  deltaPercent: z.number(),
});
export type MostImprovedArea = z.infer<typeof mostImprovedAreaSchema>;

/** One day of the pooled organisation completion trendline. */
export const organizationTrendPointSchema = z.object({
  date: isoDateStringSchema,
  completedCount: z.number().int().min(0),
  scheduledCount: z.number().int().min(0),
  completionPercent: percentSchema,
});
export type OrganizationTrendPoint = z.infer<
  typeof organizationTrendPointSchema
>;

export const scoreBucketSchema = z.enum(['0-25', '26-50', '51-75', '76-100']);
export type ScoreBucket = z.infer<typeof scoreBucketSchema>;

export const scoreDistributionEntrySchema = z.object({
  bucket: scoreBucketSchema,
  memberCount: z.number().int().min(0),
});
export type ScoreDistributionEntry = z.infer<
  typeof scoreDistributionEntrySchema
>;

/** A member who has an active SUMMARY_ONLY consent: the only named data. */
export const sharedMemberSummarySchema = z.object({
  userId: z.uuid(),
  name: z.string().nullable(),
  sharedSince: dateSchema,
  overallScore: percentSchema,
  lifeAreas: z.array(
    z.object({
      lifeAreaId: z.uuid(),
      name: z.string(),
      colorHex: z.string(),
      completionPercent: percentSchema,
    }),
  ),
});
export type SharedMemberSummary = z.infer<typeof sharedMemberSummarySchema>;

/**
 * GET /dashboard/organization: anonymised aggregates for coaches and org
 * admins. When fewer than `minimumParticipants` members were active in the
 * last 7 days, `suppressed` is true and every breakdown that could single out
 * a member is null. `sharedWithYou` only lists members who opted in.
 */
export const organizationDashboardResponseSchema = z.object({
  asOfDate: isoDateStringSchema,
  totalMembers: z.number().int().min(0),
  /** Members with at least one check-in in the last 7 days. */
  activeMembers: z.number().int().min(0),
  participationRate: percentSchema,
  previousParticipationRate: percentSchema,
  /** Percentage points vs. the previous 7 days. */
  participationDelta: z.number(),
  minimumParticipants: z.number().int().min(1),
  suppressed: z.boolean(),
  suppressionReason: z.string().nullable(),
  averageScore: percentSchema.nullable(),
  mostImprovedArea: mostImprovedAreaSchema.nullable(),
  lifeAreas: z.array(organizationLifeAreaTrendSchema).nullable(),
  trend: z.array(organizationTrendPointSchema).nullable(),
  scoreDistribution: z.array(scoreDistributionEntrySchema).nullable(),
  sharedWithYou: z.array(sharedMemberSummarySchema),
});
export type OrganizationDashboardResponse = z.infer<
  typeof organizationDashboardResponseSchema
>;
