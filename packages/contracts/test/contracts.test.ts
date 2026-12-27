const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { z } = require('zod');
const {
  checkInResponseSchema,
  checkInsForDayRequestSchema,
  checkInsForDayResponseSchema,
  checkInUpsertRequestSchema,
  coachMemberDetailResponseSchema,
  coachMemberListResponseSchema,
  coachNeedsAttentionResponseSchema,
  frequencySchema,
  goalDraftCreateRequestSchema,
  goalDraftJobResponseSchema,
  goalDraftOutputSchema,
  goalListRequestSchema,
  goalProgressSchema,
  goalResponseSchema,
  goalTemplateAssignRequestSchema,
  goalTemplateCreateRequestSchema,
  goalTemplateResponseSchema,
  habitAdjustmentAcceptResponseSchema,
  habitAdjustmentJobPayloadSchema,
  habitAdjustmentListResponseSchema,
  habitAdjustmentOutputSchema,
  habitAdjustmentPromptContextSchema,
  habitAdjustmentResponseSchema,
  habitArchiveRequestSchema,
  habitCreateRequestSchema,
  habitListRequestSchema,
  habitListResponseSchema,
  habitResponseSchema,
  habitUpdateRequestSchema,
  historyRequestSchema,
  historyResponseSchema,
  isoDateStringSchema,
  lifeAreaListResponseSchema,
  lifeAreaResponseSchema,
  memberDashboardResponseSchema,
  recommendationSetSchema,
} = require('../dist/index.js');

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';

describe('recommendationSetSchema', () => {
  it('declares all four areas as required properties for Ollama structured generation', () => {
    const schema = z.toJSONSchema(recommendationSetSchema);
    const areas = schema.properties.recommendations;
    const keys = ['career', 'health', 'social', 'learning'];
    assert.deepEqual(areas.required, keys);
    assert.deepEqual(Object.keys(areas.properties), keys);
    assert.equal(areas.additionalProperties, false);
    for (const key of keys) {
      assert.equal(areas.properties[key].minItems, 3);
      assert.equal(areas.properties[key].maxItems, 5);
    }
  });
});

describe('isoDateStringSchema', () => {
  it('accepts valid YYYY-MM-DD dates including leap day', () => {
    assert.equal(isoDateStringSchema.parse('2026-12-14'), '2026-12-14');
    assert.equal(isoDateStringSchema.parse('2024-02-29'), '2024-02-29');
  });

  it('rejects invalid calendar dates, timestamps, and garbage strings', () => {
    for (const invalid of [
      '2026-02-29',
      '2026-13-01',
      '2026-12-14T00:00:00.000Z',
      'not-a-date',
      '',
    ]) {
      assert.equal(isoDateStringSchema.safeParse(invalid).success, false);
    }
  });
});

describe('frequencySchema', () => {
  it('accepts DAILY and WEEKDAYS with omitted or null frequencyConfig', () => {
    assert.equal(
      frequencySchema.safeParse({ frequencyType: 'DAILY' }).success,
      true,
    );
    assert.equal(
      frequencySchema.safeParse({
        frequencyType: 'DAILY',
        frequencyConfig: null,
      }).success,
      true,
    );
    assert.equal(
      frequencySchema.safeParse({ frequencyType: 'WEEKDAYS' }).success,
      true,
    );
    assert.equal(
      frequencySchema.safeParse({
        frequencyType: 'WEEKDAYS',
        frequencyConfig: null,
      }).success,
      true,
    );
  });

  it('rejects invalid frequencyConfig on DAILY and WEEKDAYS', () => {
    assert.equal(
      frequencySchema.safeParse({
        frequencyType: 'DAILY',
        frequencyConfig: { target: 3 },
      }).success,
      false,
    );
    assert.equal(
      frequencySchema.safeParse({
        frequencyType: 'WEEKDAYS',
        frequencyConfig: { days: [1, 2] },
      }).success,
      false,
    );
  });

  it('validates CUSTOM_DAYS with unique ISO weekdays 1..7', () => {
    assert.equal(
      frequencySchema.safeParse({
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [1, 3, 5] },
      }).success,
      true,
    );

    for (const badConfig of [
      undefined,
      { days: [] },
      { days: [0] },
      { days: [8] },
      { days: [1.5] },
      { days: [1, 1] },
    ]) {
      assert.equal(
        frequencySchema.safeParse({
          frequencyType: 'CUSTOM_DAYS',
          frequencyConfig: badConfig,
        }).success,
        false,
      );
    }
  });

  it('validates X_PER_WEEK with integer target 1..7', () => {
    assert.equal(
      frequencySchema.safeParse({
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 1 },
      }).success,
      true,
    );
    assert.equal(
      frequencySchema.safeParse({
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 7 },
      }).success,
      true,
    );

    for (const badConfig of [
      undefined,
      { target: 0 },
      { target: 8 },
      { target: 2.5 },
    ]) {
      assert.equal(
        frequencySchema.safeParse({
          frequencyType: 'X_PER_WEEK',
          frequencyConfig: badConfig,
        }).success,
        false,
      );
    }
  });

  it('converts cleanly to JSON Schema for Ollama structured outputs', () => {
    const jsonSchema = z.toJSONSchema(frequencySchema);
    assert.equal(typeof jsonSchema, 'object');
    assert.ok(jsonSchema !== null);
  });
});

describe('life area schemas', () => {
  it('validates lifeAreaResponseSchema and lifeAreaListResponseSchema', () => {
    const area = {
      id: UUID_1,
      organizationId: UUID_2,
      userId: null,
      key: 'career',
      name: 'Career',
      colorHex: '#3B82F6',
      sortOrder: 1,
      isDefault: true,
      isArchived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date(),
    };

    assert.equal(lifeAreaResponseSchema.safeParse(area).success, true);
    assert.equal(
      lifeAreaListResponseSchema.safeParse({ lifeAreas: [area] }).success,
      true,
    );
    assert.equal(
      lifeAreaResponseSchema.safeParse({ ...area, id: 'bad-uuid' }).success,
      false,
    );
  });
});

describe('habit schemas', () => {
  it('validates habitCreateRequestSchema and habitUpdateRequestSchema for all 4 frequency types', () => {
    const payloads = [
      { lifeAreaId: UUID_1, title: 'Drink water', frequencyType: 'DAILY' },
      {
        lifeAreaId: UUID_1,
        title: 'Inbox zero',
        notes: 'Morning routine',
        frequencyType: 'WEEKDAYS',
        frequencyConfig: null,
      },
      {
        lifeAreaId: UUID_1,
        title: 'Strength training',
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [1, 3, 5] },
      },
      {
        lifeAreaId: UUID_1,
        title: 'Read 30 pages',
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 4 },
      },
    ];

    for (const payload of payloads) {
      assert.equal(habitCreateRequestSchema.safeParse(payload).success, true);
      assert.equal(habitUpdateRequestSchema.safeParse(payload).success, true);
    }

    assert.equal(
      habitCreateRequestSchema.safeParse({
        lifeAreaId: UUID_1,
        title: '   ',
        frequencyType: 'DAILY',
      }).success,
      false,
    );
    assert.equal(
      habitCreateRequestSchema.safeParse({
        lifeAreaId: 'not-a-uuid',
        title: 'Valid',
        frequencyType: 'DAILY',
      }).success,
      false,
    );
    assert.equal(
      habitCreateRequestSchema.safeParse({
        lifeAreaId: UUID_1,
        title: 'Gym',
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [] },
      }).success,
      false,
    );
  });

  it('validates habitArchiveRequestSchema', () => {
    assert.equal(
      habitArchiveRequestSchema.safeParse({ isArchived: true }).success,
      true,
    );
    assert.equal(
      habitArchiveRequestSchema.safeParse({ isArchived: false }).success,
      true,
    );
    assert.equal(
      habitArchiveRequestSchema.safeParse({ isArchived: 'true' }).success,
      false,
    );
  });

  it('validates habitResponseSchema and habitListResponseSchema', () => {
    const habit = {
      id: UUID_1,
      organizationId: UUID_2,
      userId: UUID_3,
      lifeAreaId: UUID_4,
      goalId: null,
      coachId: null,
      title: 'Morning walk',
      notes: null,
      frequencyType: 'DAILY',
      frequencyConfig: null,
      isArchived: false,
      parentHabitId: null,
      createdAt: '2026-12-14T10:00:00.000Z',
      updatedAt: '2026-12-14T10:00:00.000Z',
      lifeArea: {
        id: UUID_4,
        key: 'health',
        name: 'Health',
        colorHex: '#10B981',
        sortOrder: 2,
      },
      currentStreak: 5,
    };

    assert.equal(habitResponseSchema.safeParse(habit).success, true);
    assert.equal(
      habitListResponseSchema.safeParse({ habits: [habit], total: 1 }).success,
      true,
    );
    assert.equal(
      habitResponseSchema.safeParse({
        ...habit,
        parentHabitId: UUID_1,
      }).success,
      true,
    );
  });

  it('parses habitListRequestSchema query params safely without boolean coercion bugs', () => {
    assert.deepEqual(habitListRequestSchema.parse({}), {
      archived: false,
    });
    assert.deepEqual(habitListRequestSchema.parse({ archived: 'false' }), {
      archived: false,
    });
    assert.deepEqual(habitListRequestSchema.parse({ archived: 'true' }), {
      archived: true,
    });
    assert.equal(
      habitListRequestSchema.safeParse({ archived: 'invalid' }).success,
      false,
    );
    const emptyParams = habitListRequestSchema.parse({
      lifeAreaId: '',
      q: '   ',
    });
    assert.equal(emptyParams.archived, false);
    assert.equal(emptyParams.lifeAreaId, undefined);
    assert.equal(emptyParams.q, undefined);
    assert.equal(
      habitListRequestSchema.safeParse({ lifeAreaId: 'not-a-uuid' }).success,
      false,
    );
  });
});

describe('check-in and history schemas', () => {
  it('validates checkInUpsertRequestSchema', () => {
    assert.equal(
      checkInUpsertRequestSchema.safeParse({ status: 'COMPLETED' }).success,
      true,
    );
    assert.equal(
      checkInUpsertRequestSchema.safeParse({
        status: 'SKIPPED',
        note: 'Rest day',
      }).success,
      true,
    );
    assert.equal(
      checkInUpsertRequestSchema.safeParse({ status: null, note: null })
        .success,
      true,
    );
    assert.equal(
      checkInUpsertRequestSchema.safeParse({ status: 'UNKNOWN' }).success,
      false,
    );
    assert.equal(
      checkInUpsertRequestSchema.safeParse({
        status: 'COMPLETED',
        note: 'a'.repeat(501),
      }).success,
      false,
    );
  });

  it('validates checkInResponseSchema, checkInsForDayRequestSchema, and checkInsForDayResponseSchema', () => {
    assert.equal(
      checkInResponseSchema.safeParse({
        id: null,
        habitId: UUID_1,
        checkInDate: '2026-12-14',
        status: null,
        note: null,
        recordedAt: null,
        updatedAt: null,
      }).success,
      true,
    );
    assert.equal(
      checkInResponseSchema.safeParse({
        id: UUID_2,
        habitId: UUID_1,
        checkInDate: '2026-12-14',
        status: 'COMPLETED',
        note: 'Felt great',
        recordedAt: '2026-12-14T12:00:00.000Z',
        updatedAt: '2026-12-14T12:00:00.000Z',
      }).success,
      true,
    );
    assert.deepEqual(checkInsForDayRequestSchema.parse({ date: '' }), {
      date: undefined,
    });
    assert.equal(
      checkInsForDayRequestSchema.safeParse({ date: '2026-12-14' }).success,
      true,
    );

    const dayResponse = {
      date: '2026-12-14',
      totalCompleted: 1,
      totalScheduled: 2,
      groups: [
        {
          lifeArea: {
            id: UUID_4,
            key: 'health',
            name: 'Health',
            colorHex: '#10B981',
            sortOrder: 2,
          },
          completedCount: 1,
          scheduledCount: 2,
          habits: [
            {
              habitId: UUID_1,
              organizationId: UUID_2,
              organizationName: 'TechCorp',
              organizationType: 'ORGANIZATION',
              lifeAreaId: UUID_4,
              goalId: null,
              goalTitle: null,
              coachId: null,
              coachName: null,
              title: 'Run 5k',
              notes: null,
              parentHabitId: null,
              frequencyType: 'X_PER_WEEK',
              frequencyConfig: { target: 3 },
              status: 'COMPLETED',
              note: null,
              currentStreak: 2,
            },
          ],
        },
      ],
    };

    assert.equal(
      checkInsForDayResponseSchema.safeParse(dayResponse).success,
      true,
    );
    assert.equal(
      checkInsForDayResponseSchema.safeParse({
        ...dayResponse,
        totalCompleted: -1,
      }).success,
      false,
    );
  });

  it('validates historyRequestSchema date order and 92-day max window', () => {
    assert.equal(
      historyRequestSchema.safeParse({
        from: '2026-01-01',
        to: '2026-04-02',
      }).success,
      true,
    );
    assert.equal(
      historyRequestSchema.safeParse({
        from: '2026-12-14',
        to: '2026-12-14',
      }).success,
      true,
    );
    assert.equal(
      historyRequestSchema.safeParse({
        from: '2026-12-15',
        to: '2026-12-14',
      }).success,
      false,
    );
    assert.equal(
      historyRequestSchema.safeParse({
        from: '2026-01-01',
        to: '2026-04-03',
      }).success,
      false,
    );
  });

  it('validates historyResponseSchema', () => {
    assert.equal(
      historyResponseSchema.safeParse({
        from: '2026-12-01',
        to: '2026-12-02',
        days: [
          {
            date: '2026-12-01',
            completedCount: 3,
            skippedCount: 1,
            scheduledCount: 4,
            completionRate: 75,
          },
        ],
      }).success,
      true,
    );
  });
});

describe('memberDashboardResponseSchema', () => {
  it('validates dashboard structure and numeric bounds', () => {
    const valid = {
      asOfDate: '2026-12-14',
      overallScore: 84,
      currentStreak: 7,
      bestStreak: 14,
      todayProgress: { completed: 3, scheduled: 5 },
      totalActiveHabits: 6,
      lifeAreaCompletions: [
        {
          lifeAreaId: UUID_4,
          key: 'health',
          name: 'Health',
          colorHex: '#10B981',
          sortOrder: 2,
          activeHabitCount: 2,
          completedCount: 8,
          scheduledCount: 10,
          completionPercent: 80,
        },
      ],
      heatmap: [
        {
          date: '2026-12-14',
          completedCount: 3,
          scheduledCount: 5,
          intensityLevel: 3,
        },
      ],
    };

    assert.equal(memberDashboardResponseSchema.safeParse(valid).success, true);
    assert.equal(
      memberDashboardResponseSchema.safeParse({
        ...valid,
        overallScore: 101,
      }).success,
      false,
    );
    assert.equal(
      memberDashboardResponseSchema.safeParse({
        ...valid,
        overallScore: -1,
      }).success,
      false,
    );
    assert.equal(
      memberDashboardResponseSchema.safeParse({
        ...valid,
        heatmap: [
          {
            date: '2026-12-14',
            completedCount: 3,
            scheduledCount: 5,
            intensityLevel: 5,
          },
        ],
      }).success,
      false,
    );
  });
});

describe('habit adjustment contracts', () => {
  it('validates habitAdjustmentPromptContextSchema including nullable profile fields and missRate bounds', () => {
    const valid = {
      title: 'Read 30 pages',
      frequency: { frequencyType: 'DAILY', frequencyConfig: {} },
      missedScheduledCount: 3,
      missRate: 43,
      stressLevel: 7,
      sleepHours: 5.5,
    };

    assert.equal(
      habitAdjustmentPromptContextSchema.safeParse(valid).success,
      true,
    );
    assert.equal(
      habitAdjustmentPromptContextSchema.safeParse({
        ...valid,
        stressLevel: null,
        sleepHours: null,
      }).success,
      true,
    );
    assert.equal(
      habitAdjustmentPromptContextSchema.safeParse({ ...valid, missRate: 101 })
        .success,
      false,
    );
    assert.equal(
      habitAdjustmentPromptContextSchema.safeParse({ ...valid, missRate: -1 })
        .success,
      false,
    );
    assert.equal(
      habitAdjustmentPromptContextSchema.safeParse({
        ...valid,
        extra: 'rejected',
      }).success,
      false,
    );
  });

  it('validates habitAdjustmentOutputSchema and converts cleanly to JSON Schema', () => {
    const valid = {
      suggestedTitle: 'Read 15 pages',
      frequency: { frequencyType: 'WEEKDAYS', frequencyConfig: {} },
      rationale: 'Keep the habit smaller while restarting.',
    };

    assert.equal(habitAdjustmentOutputSchema.safeParse(valid).success, true);
    const jsonSchema = z.toJSONSchema(habitAdjustmentOutputSchema);
    assert.equal(jsonSchema.type, 'object');
    assert.equal(jsonSchema.additionalProperties, false);
  });

  it('validates habitAdjustmentJobPayloadSchema as strict habitId reference', () => {
    assert.equal(
      habitAdjustmentJobPayloadSchema.safeParse({ habitId: UUID_1 }).success,
      true,
    );
    assert.equal(
      habitAdjustmentJobPayloadSchema.safeParse({
        habitId: UUID_1,
        missRate: 50,
      }).success,
      false,
    );
    assert.equal(
      habitAdjustmentJobPayloadSchema.safeParse({ habitId: 'not-a-uuid' })
        .success,
      false,
    );
  });

  it('validates adjustment response, list, and accept response schemas', () => {
    const adjustment = {
      id: UUID_1,
      habitId: UUID_2,
      habitTitle: 'Read 30 pages',
      lifeArea: {
        id: UUID_4,
        key: 'learning',
        name: 'Learning',
        colorHex: '#8B5CF6',
        sortOrder: 4,
      },
      suggestedTitle: 'Read 15 pages',
      suggestedFrequency: { frequencyType: 'WEEKDAYS' },
      rationale: 'You missed 43% of scheduled check-ins recently.',
      missCountWindow: 3,
      status: 'PENDING',
      cooldownUntil: null,
      createdAt: '2026-12-22T10:00:00.000Z',
      updatedAt: '2026-12-22T10:00:00.000Z',
    };

    const habit = {
      id: UUID_3,
      organizationId: UUID_2,
      userId: UUID_4,
      lifeAreaId: UUID_4,
      goalId: null,
      coachId: null,
      title: 'Read 15 pages',
      notes: null,
      frequencyType: 'WEEKDAYS',
      isArchived: false,
      parentHabitId: UUID_2,
      createdAt: '2026-12-22T10:05:00.000Z',
      updatedAt: '2026-12-22T10:05:00.000Z',
      currentStreak: 0,
    };

    assert.equal(
      habitAdjustmentResponseSchema.safeParse(adjustment).success,
      true,
    );
    assert.equal(
      habitAdjustmentListResponseSchema.safeParse({
        adjustments: [adjustment],
      }).success,
      true,
    );
    assert.equal(
      habitAdjustmentAcceptResponseSchema.safeParse({
        adjustment: { ...adjustment, status: 'ACCEPTED' },
        habit,
      }).success,
      true,
    );
    assert.equal(
      habitAdjustmentResponseSchema.safeParse({
        ...adjustment,
        status: 'SUPERSEDED',
      }).success,
      false,
    );
  });
});

describe('OHT-51 coach tools, goals, templates, and AI draft schemas', () => {
  it('validates goalProgressSchema, goalListRequestSchema, and enriched goalResponseSchema', () => {
    const progress = {
      linkedHabitsCount: 2,
      activeHabitsCount: 2,
      completedTodayCount: 1,
      scheduledTodayCount: 2,
      weeklyCompletionRate: 75,
      totalCheckInsLast7Days: 6,
    };
    assert.equal(goalProgressSchema.safeParse(progress).success, true);
    assert.deepEqual(goalListRequestSchema.parse({}), {
      archived: false,
      scope: 'all',
    });
    assert.equal(
      goalResponseSchema.safeParse({
        id: UUID_1,
        organizationId: UUID_2,
        organizationName: 'TechCorp',
        organizationType: 'ORGANIZATION',
        userId: UUID_3,
        coachId: UUID_4,
        coachName: 'Coach Ada',
        title: 'Build stamina',
        description: null,
        isArchived: false,
        createdAt: '2026-12-27T10:00:00.000Z',
        updatedAt: '2026-12-27T10:00:00.000Z',
        habits: [],
        progress,
      }).success,
      true,
    );
  });

  it('validates goal template create/assign/response and AI draft schemas', () => {
    assert.equal(
      goalTemplateCreateRequestSchema.safeParse({
        title: 'Sleep Reset',
        description: '2-week sleep plan',
        habits: [
          {
            title: 'Lights out at 10:30pm',
            lifeAreaId: UUID_1,
            frequencyType: 'DAILY',
          },
        ],
      }).success,
      true,
    );
    assert.equal(
      goalTemplateAssignRequestSchema.safeParse({ memberIds: [UUID_2] })
        .success,
      true,
    );
    assert.equal(
      goalTemplateResponseSchema.safeParse({
        id: UUID_1,
        organizationId: UUID_2,
        coachId: UUID_3,
        title: 'Sleep Reset',
        description: null,
        isArchived: false,
        createdAt: '2026-12-27T10:00:00.000Z',
        updatedAt: '2026-12-27T10:00:00.000Z',
        habits: [
          {
            id: UUID_4,
            lifeAreaId: UUID_1,
            lifeArea: {
              id: UUID_1,
              key: 'health',
              name: 'Health',
              colorHex: '#10B981',
              sortOrder: 2,
            },
            title: 'Lights out',
            notes: null,
            sortOrder: 0,
            frequencyType: 'DAILY',
            frequencyConfig: null,
          },
        ],
      }).success,
      true,
    );
    assert.deepEqual(
      goalDraftCreateRequestSchema.parse({ goalTitle: 'Run a 5k' }),
      { goalTitle: 'Run a 5k', habitCount: 3 },
    );
    assert.equal(
      goalDraftOutputSchema.safeParse({
        habits: [
          {
            title: 'Walk 15 min',
            rationale: 'Builds consistency safely.',
            lifeAreaKey: 'health',
            frequency: { frequencyType: 'DAILY', frequencyConfig: {} },
          },
        ],
      }).success,
      true,
    );
    assert.equal(
      goalDraftJobResponseSchema.safeParse({
        job: {
          id: UUID_1,
          jobType: 'GOAL_DRAFT_HABITS',
          status: 'SUCCEEDED',
          lastError: null,
        },
        habits: [
          {
            title: 'Walk 15 min',
            rationale: 'Builds consistency safely.',
            lifeAreaKey: 'health',
            lifeAreaId: UUID_2,
            frequencyType: 'DAILY',
            frequencyConfig: null,
          },
        ],
      }).success,
      true,
    );
  });

  it('validates coach roster, needs-attention, and member detail schemas', () => {
    const member = {
      memberId: UUID_1,
      name: 'Maya',
      assignedAt: '2026-12-01T00:00:00.000Z',
      sharingScope: 'SUMMARY_ONLY',
      assignedGoalsCount: 1,
      assignedHabitsCount: 2,
      assignedCompletionRate7d: 30,
      missedDays7d: 4,
      needsAttention: true,
      attentionReason: '30% adherence over 7 days',
      pendingAdjustmentsCount: 1,
    };
    assert.equal(
      coachMemberListResponseSchema.safeParse({
        members: [member],
        needsAttention: [member],
      }).success,
      true,
    );
    assert.equal(
      coachNeedsAttentionResponseSchema.safeParse({
        members: [member],
        pendingAdjustmentsCount: 1,
      }).success,
      true,
    );
    assert.equal(
      coachMemberDetailResponseSchema.safeParse({
        member: {
          id: UUID_1,
          name: 'Maya',
          assignedAt: '2026-12-01T00:00:00.000Z',
          sharingScope: 'SUMMARY_ONLY',
        },
        assignedGoals: [],
        personalSummary: { overallScore: 60, lifeAreas: [] },
        personalGoals: [],
        personalHabits: [],
        pendingAdjustments: [],
        sharedLifeAreas: [],
      }).success,
      true,
    );
  });
});
