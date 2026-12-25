const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const {
  recommendationSchema,
  aiRecommendationResponseSchema,
  recommendationListRequestSchema,
  recommendationListResponseSchema,
  recommendationRefreshResponseSchema,
} = require('../dist/index.js');

describe('recommendation API contracts', () => {
  it('trims model output and rejects blank titles or rationales', () => {
    const suggestion = {
      title: '  Read a page  ',
      rationale: '  Start small.  ',
      frequency: { frequencyType: 'DAILY', frequencyConfig: {} },
    };
    assert.equal(recommendationSchema.parse(suggestion).title, 'Read a page');
    assert.equal(
      recommendationSchema.safeParse({ ...suggestion, title: ' ' }).success,
      false,
    );
    assert.equal(
      recommendationSchema.safeParse({ ...suggestion, rationale: ' ' }).success,
      false,
    );
  });
  it('validates optional life-area filtering and rejects ownership overrides', () => {
    assert.deepEqual(recommendationListRequestSchema.parse({}), {});
    for (const query of [
      { lifeAreaId: 'invalid' },
      { userId: 'other' },
      { organizationId: 'other' },
    ])
      assert.equal(
        recommendationListRequestSchema.safeParse(query).success,
        false,
      );
  });
  it('reuses habit frequencies and accepts both serialized and Prisma timestamps', () => {
    const row = {
      id: '11111111-1111-4111-8111-111111111111',
      lifeAreaId: '22222222-2222-4222-8222-222222222222',
      title: 'Read for five minutes',
      rationale: 'A small step.',
      suggestedFrequency: {
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [1, 3, 5] },
      },
      status: 'PENDING',
      acceptedHabitId: null,
      createdAt: '2026-12-25T12:00:00Z',
      updatedAt: '2026-12-25T12:00:00Z',
    };
    assert.equal(
      aiRecommendationResponseSchema.parse(row).createdAt,
      row.createdAt,
    );
    const timestamp = new Date(row.createdAt);
    assert.equal(
      aiRecommendationResponseSchema.parse({ ...row, createdAt: timestamp })
        .createdAt,
      timestamp,
    );
    assert.equal(
      aiRecommendationResponseSchema.safeParse({
        ...row,
        suggestedFrequency: {
          frequencyType: 'CUSTOM_DAYS',
          frequencyConfig: { days: [1, 1] },
        },
      }).success,
      false,
    );
    assert.equal(
      aiRecommendationResponseSchema.safeParse({ ...row, status: 'UNKNOWN' })
        .success,
      false,
    );
  });
  it('returns terminal job state and cooldown separately from pending recommendation groups', () => {
    const job = {
      id: '11111111-1111-4111-8111-111111111111',
      jobType: 'RECOMMENDATIONS',
      status: 'FAILED',
    };
    assert.deepEqual(
      recommendationListResponseSchema.parse({
        groups: [],
        latestJob: job,
        nextRefreshAt: null,
      }),
      { groups: [], latestJob: job, nextRefreshAt: null },
    );
    assert.equal(
      recommendationRefreshResponseSchema.parse({
        job,
        nextRefreshAt: '2026-12-25T12:10:00Z',
      }).nextRefreshAt,
      '2026-12-25T12:10:00Z',
    );
  });
});
