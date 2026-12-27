import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomBytes } from 'crypto';
import { createDefaultLifeAreas, type UserRole } from '@repo/db';
import {
  checkInsForDayResponseSchema,
  coachMemberDetailResponseSchema,
  coachMemberListResponseSchema,
  coachNeedsAttentionResponseSchema,
  goalDraftJobResponseSchema,
  type GoalDraftJobResponse,
  goalListResponseSchema,
  goalTemplateAssignResponseSchema,
  goalTemplateResponseSchema,
  habitAdjustmentAcceptResponseSchema,
  habitAdjustmentListResponseSchema,
} from '@repo/contracts';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/app.setup';
import { PrismaService } from '../src/database/prisma.service';
import { SessionService } from '../src/auth/session.service';
import { SESSION_COOKIE_NAME } from '../src/auth/session.constants';
import { AI_COACH_PROVIDER } from '../src/ai-coaching/ai-coach.provider';
import { StubAiCoachProvider } from '../src/ai-coaching/stub-ai-coach.provider';
import { AI_COACHING_QUEUE } from '../src/ai-coaching/ai-coaching.constants';
import { HabitAdjustmentsService } from '../src/habit-adjustments/habit-adjustments.service';
import { addDays, localDateFor } from '../src/dashboard';

describe('Coach tools, goal progress & unified Today (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let sessions: SessionService;
  let aiQueue: Queue;
  const runId = randomBytes(4).toString('hex');
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let userSeq = 0;
  const today = localDateFor(new Date(), 'UTC');

  async function createUser(
    organizationId: string | null,
    role: UserRole,
    name: string,
  ) {
    const created = await prisma.user.create({
      data: {
        name,
        email: `e2e-j11-${userSeq++}-${runId}@example.com`,
        role,
        isConfirmed: true,
        timezone: 'UTC',
        organizationId,
      },
    });
    if (organizationId) {
      await prisma.organizationMembership.create({
        data: { userId: created.id, organizationId, role, status: 'ACTIVE' },
      });
    }
    userIds.push(created.id);
    return created;
  }

  async function createOrg(label: string, type: 'PERSONAL' | 'ORGANIZATION') {
    const owner = await createUser(
      null,
      type === 'PERSONAL' ? 'MEMBER' : 'ORG_ADMIN',
      `${label} Owner`,
    );
    const org = await prisma.organization.create({
      data: {
        name: `${label} ${runId}`,
        slug: `e2e-j11-${label.toLowerCase()}-${runId}`,
        type,
        status: 'ACTIVE',
        createdById: owner.id,
      },
    });
    orgIds.push(org.id);
    await prisma.user.update({
      where: { id: owner.id },
      data: { organizationId: org.id },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: owner.id,
        organizationId: org.id,
        role: type === 'PERSONAL' ? 'MEMBER' : 'ORG_ADMIN',
        status: 'ACTIVE',
      },
    });
    await createDefaultLifeAreas(prisma, org.id);
    const health = await prisma.lifeArea.findFirstOrThrow({
      where: { organizationId: org.id, userId: null, key: 'health' },
    });
    return { org, owner, health };
  }

  async function signIn(userId: string, activeOrgId: string) {
    const sid = await sessions.createSession(userId, activeOrgId);
    return `${SESSION_COOKIE_NAME}=${sid}`;
  }

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const fixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_COACH_PROVIDER)
      .useValue(new StubAiCoachProvider())
      .overrideProvider(getQueueToken(AI_COACHING_QUEUE))
      .useFactory({
        factory: () =>
          new Queue(AI_COACHING_QUEUE, {
            connection: { url: process.env.REDIS_URL },
            prefix: `e2e-j11-ai-${runId}`,
          }),
      })
      .compile();

    app = fixture.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    sessions = app.get(SessionService);
    aiQueue = app.get(getQueueToken(AI_COACHING_QUEUE));
  }, 30_000);

  afterAll(async () => {
    await Promise.all(userIds.map((id) => sessions.deleteAllUserSessions(id)));
    if (userIds.length > 0) {
      await prisma.organizationMembership.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (orgIds.length > 0) {
      await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    }
    await app?.close();
    await aiQueue?.obliterate({ force: true });
    await aiQueue?.close();
  });

  it('runs coach goal authoring, unified cross-org Today check-in, goal progress, and sharing tiers', async () => {
    const personal = await createOrg('Personal', 'PERSONAL');
    const work = await createOrg('WorkOrg', 'ORGANIZATION');
    const otherOrg = await createOrg('OtherOrg', 'ORGANIZATION');
    const coach1 = await createUser(work.org.id, 'COACH', 'Coach One');
    const coach2 = await createUser(work.org.id, 'COACH', 'Coach Two');

    const member = personal.owner;
    await prisma.organizationMembership.create({
      data: {
        userId: member.id,
        organizationId: work.org.id,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
    await prisma.coachMemberAssignment.create({
      data: {
        organizationId: work.org.id,
        coachId: coach1.id,
        memberId: member.id,
      },
    });

    // Member has a personal habit in Personal workspace and a personal habit in WorkOrg
    const personalHabit = await prisma.habit.create({
      data: {
        organizationId: personal.org.id,
        userId: member.id,
        lifeAreaId: personal.health.id,
        title: `Personal stretch ${runId}`,
        frequencyType: 'DAILY',
      },
    });
    const workPersonalGoal = await prisma.goal.create({
      data: {
        organizationId: work.org.id,
        userId: member.id,
        coachId: null,
        title: `Private Work Goal ${runId}`,
      },
    });
    const workPersonalHabit = await prisma.habit.create({
      data: {
        organizationId: work.org.id,
        userId: member.id,
        lifeAreaId: work.health.id,
        goalId: workPersonalGoal.id,
        coachId: null,
        title: `Private Work Habit ${runId}`,
        frequencyType: 'DAILY',
      },
    });
    // Non-member org habit must never appear in cross-org reads
    const outsider = await createUser(otherOrg.org.id, 'MEMBER', 'Outsider');
    await prisma.habit.create({
      data: {
        organizationId: otherOrg.org.id,
        userId: outsider.id,
        lifeAreaId: otherOrg.health.id,
        title: `Outsider Secret ${runId}`,
        frequencyType: 'DAILY',
      },
    });

    const coach1Cookie = await signIn(coach1.id, work.org.id);
    const coach2Cookie = await signIn(coach2.id, work.org.id);
    // Member stays in PERSONAL workspace throughout!
    const memberPersonalCookie = await signIn(member.id, personal.org.id);

    // Coach 1 assigns a goal + daily habit
    const createdGoalRes = await http()
      .post(`/coach/members/${member.id}/goals`)
      .set('Cookie', coach1Cookie)
      .send({
        title: `Stamina Plan ${runId}`,
        description: 'Build aerobic base',
        habits: [
          {
            lifeAreaId: work.health.id,
            title: `Brisk walk ${runId}`,
            frequencyType: 'DAILY',
          },
        ],
      })
      .expect(201);
    const assignedHabitId = (
      createdGoalRes.body as { goal: { habits: Array<{ id: string }> } }
    ).goal.habits[0]!.id;

    // Cross-coach isolation: Coach 2 cannot open Coach 1's member
    await http()
      .get(`/coach/members/${member.id}`)
      .set('Cookie', coach2Cookie)
      .expect(403);

    // Member sees Personal + WorkOrg habits in ONE unified /check-ins without switching workspace
    const todayRes = await http()
      .get(`/check-ins?date=${today}`)
      .set('Cookie', memberPersonalCookie)
      .expect(200);
    const todayBody = checkInsForDayResponseSchema.parse(todayRes.body);
    const allItems = todayBody.groups.flatMap((g) => g.habits);
    const titles = allItems.map((i) => i.title);
    expect(titles).toContain(personalHabit.title);
    expect(titles).toContain(`Brisk walk ${runId}`);
    expect(titles).toContain(workPersonalHabit.title);
    expect(titles).not.toContain(`Outsider Secret ${runId}`);

    const assignedItem = allItems.find((i) => i.habitId === assignedHabitId)!;
    expect(assignedItem.organizationId).toBe(work.org.id);
    expect(assignedItem.coachName).toBe('Coach One');
    expect(assignedItem.goalTitle).toBe(`Stamina Plan ${runId}`);

    // Member checks in to the WorkOrg coach-assigned habit WITHOUT switching away from PERSONAL
    await http()
      .put(`/habits/${assignedHabitId}/check-ins/${today}`)
      .set('Cookie', memberPersonalCookie)
      .send({ status: 'COMPLETED' })
      .expect(200);

    // Member /goals returns cross-org goals with rolled-up progress matching the check-in
    const goalsRes = await http()
      .get('/goals')
      .set('Cookie', memberPersonalCookie)
      .expect(200);
    const goalsList = goalListResponseSchema.parse(goalsRes.body);
    const staminaGoal = goalsList.goals.find(
      (g) => g.title === `Stamina Plan ${runId}`,
    );
    expect(staminaGoal).toBeDefined();
    expect(staminaGoal?.progress).toMatchObject({
      linkedHabitsCount: 1,
      activeHabitsCount: 1,
      completedTodayCount: 1,
      scheduledTodayCount: 1,
      weeklyCompletionRate: 100,
    });

    // Privacy tier: NONE -> personalSummary null, no private personal titles
    const noneDetailRes = await http()
      .get(`/coach/members/${member.id}`)
      .set('Cookie', coach1Cookie)
      .expect(200);
    const noneDetail = coachMemberDetailResponseSchema.parse(
      noneDetailRes.body,
    );
    expect(noneDetail.member.sharingScope).toBe('NONE');
    expect(noneDetail.personalSummary).toBeNull();
    expect(noneDetail.personalGoals).toEqual([]);
    expect(noneDetail.personalHabits).toEqual([]);
    expect(JSON.stringify(noneDetail)).not.toContain(workPersonalHabit.title);
    expect(JSON.stringify(noneDetail)).not.toContain('@example.com');

    // Privacy tier: SUMMARY_ONLY -> summary present, still zero personal titles
    const consent = await prisma.sharingConsent.create({
      data: {
        organizationId: work.org.id,
        userId: member.id,
        coachId: coach1.id,
        scope: 'SUMMARY_ONLY',
        grantedAt: new Date(),
      },
    });
    const summaryDetailRes = await http()
      .get(`/coach/members/${member.id}`)
      .set('Cookie', coach1Cookie)
      .expect(200);
    const summaryDetail = coachMemberDetailResponseSchema.parse(
      summaryDetailRes.body,
    );
    expect(summaryDetail.personalSummary).not.toBeNull();
    expect(summaryDetail.personalGoals).toEqual([]);
    expect(summaryDetail.personalHabits).toEqual([]);
    expect(JSON.stringify(summaryDetail)).not.toContain(
      workPersonalHabit.title,
    );

    // Privacy tier: FULL_HABITS -> personal goals and habits become visible
    await prisma.sharingConsent.update({
      where: { id: consent.id },
      data: { scope: 'FULL_HABITS' },
    });
    const fullDetailRes = await http()
      .get(`/coach/members/${member.id}`)
      .set('Cookie', coach1Cookie)
      .expect(200);
    const fullDetail = coachMemberDetailResponseSchema.parse(
      fullDetailRes.body,
    );
    expect(fullDetail.personalGoals.map((g) => g.title)).toContain(
      workPersonalGoal.title,
    );
    expect(fullDetail.personalHabits.map((h) => h.title)).toContain(
      workPersonalHabit.title,
    );

    // Revoking takes effect on the next request
    await prisma.sharingConsent.update({
      where: { id: consent.id },
      data: { revokedAt: new Date() },
    });
    const revokedDetail = coachMemberDetailResponseSchema.parse(
      (
        await http()
          .get(`/coach/members/${member.id}`)
          .set('Cookie', coach1Cookie)
          .expect(200)
      ).body,
    );
    expect(revokedDetail.personalSummary).toBeNull();
    expect(revokedDetail.personalHabits).toEqual([]);

    // Member cross-org RLS: cannot write cross-org when in cross-org read mode
    await expect(
      prisma.withMemberCrossOrgContext(member, (tx) =>
        tx.habit.create({
          data: {
            organizationId: work.org.id,
            userId: member.id,
            lifeAreaId: work.health.id,
            title: 'Should fail',
            frequencyType: 'DAILY',
          },
        }),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('supports Needs Attention, coach adjustment approval, goal templates, AI drafts, and template RLS', async () => {
    const orgWrap = await createOrg('CoachSuite', 'ORGANIZATION');
    const coach1 = await createUser(orgWrap.org.id, 'COACH', 'Coach Alpha');
    const coach2 = await createUser(orgWrap.org.id, 'COACH', 'Coach Beta');
    const member = await createUser(orgWrap.org.id, 'MEMBER', 'Struggling Mem');

    await prisma.coachMemberAssignment.create({
      data: {
        organizationId: orgWrap.org.id,
        coachId: coach1.id,
        memberId: member.id,
      },
    });

    const coach1Cookie = await signIn(coach1.id, orgWrap.org.id);
    const coach2Cookie = await signIn(coach2.id, orgWrap.org.id);
    const memberCookie = await signIn(member.id, orgWrap.org.id);

    // Template create -> cross-coach RLS isolation -> assign to member
    const tplRes = await http()
      .post('/coach/goal-templates')
      .set('Cookie', coach1Cookie)
      .send({
        title: `Focus Starter ${runId}`,
        description: 'Reusable coaching plan',
        habits: [
          {
            title: `Deep block ${runId}`,
            lifeAreaId: orgWrap.health.id,
            frequencyType: 'DAILY',
          },
        ],
      })
      .expect(201);
    const tpl = goalTemplateResponseSchema.parse(tplRes.body);

    const coach2Templates = await prisma.withTenantContext(coach2, (tx) =>
      tx.goalTemplate.findMany(),
    );
    expect(coach2Templates).toEqual([]);

    // Coach 1 assigns template to member
    const assignRes = await http()
      .post(`/coach/goal-templates/${tpl.id}/assign`)
      .set('Cookie', coach1Cookie)
      .send({ memberIds: [member.id] })
      .expect(201);
    const assigned = goalTemplateAssignResponseSchema.parse(assignRes.body);
    expect(assigned.assignedCount).toBe(1);
    const assignedGoalId = assigned.goals[0]!.id;
    const assignedHabitId = assigned.goals[0]!.habits[0]!.id;

    // Backdate habit creation so missed days trigger Needs Attention
    await prisma.habit.update({
      where: { id: assignedHabitId },
      data: { createdAt: new Date(`${addDays(today, -10)}T00:00:00Z`) },
    });

    const rosterRes = await http()
      .get('/coach/members')
      .set('Cookie', coach1Cookie)
      .expect(200);
    const roster = coachMemberListResponseSchema.parse(rosterRes.body);
    expect(roster.members[0]).toMatchObject({
      memberId: member.id,
      needsAttention: true,
      assignedCompletionRate7d: 0,
    });

    const needsRes = await http()
      .get('/coach/needs-attention')
      .set('Cookie', coach1Cookie)
      .expect(200);
    expect(
      coachNeedsAttentionResponseSchema.parse(needsRes.body).members,
    ).toHaveLength(1);

    // Coach-approval AI adjustment: member cannot accept; coach approves preserving goalId + coachId
    const adjustment = await prisma.aiHabitAdjustment.create({
      data: {
        organizationId: orgWrap.org.id,
        userId: member.id,
        habitId: assignedHabitId,
        coachId: coach1.id,
        requiresCoachApproval: true,
        suggestedTitle: `Lighter deep block ${runId}`,
        suggestedFrequencyType: 'WEEKDAYS',
        rationale: 'Missed scheduled days recently.',
        missCountWindow: 5,
        status: 'PENDING',
      },
    });

    // Hidden from member's self-service pending list and blocked on accept
    const memberAdjRes = await http()
      .get('/ai/adjustments')
      .set('Cookie', memberCookie)
      .expect(200);
    expect(
      habitAdjustmentListResponseSchema.parse(memberAdjRes.body).adjustments,
    ).toEqual([]);
    await http()
      .post(`/ai/adjustments/${adjustment.id}/accept`)
      .set('Cookie', memberCookie)
      .expect(403);

    // Cross-coach cannot approve or see it
    const coach2Adj = await http()
      .get('/coach/adjustments')
      .set('Cookie', coach2Cookie)
      .expect(200);
    expect(
      habitAdjustmentListResponseSchema.parse(coach2Adj.body).adjustments,
    ).toEqual([]);
    await http()
      .post(`/coach/adjustments/${adjustment.id}/approve`)
      .set('Cookie', coach2Cookie)
      .expect(404);

    // Assigning coach approves -> forked habit keeps goalId & coachId
    const approveRes = await http()
      .post(`/coach/adjustments/${adjustment.id}/approve`)
      .set('Cookie', coach1Cookie)
      .expect(200);
    const approved = habitAdjustmentAcceptResponseSchema.parse(approveRes.body);
    expect(approved.adjustment.status).toBe('ACCEPTED');
    expect(approved.habit.goalId).toBe(assignedGoalId);
    expect(approved.habit.coachId).toBe(coach1.id);
    expect(approved.habit.parentHabitId).toBe(assignedHabitId);

    // Sanity check HabitAdjustmentsService is registered
    expect(app.get(HabitAdjustmentsService)).toBeDefined();

    // AI draft habits via BullMQ + StubAiCoachProvider
    const draftStartRes = await http()
      .post('/coach/goal-drafts')
      .set('Cookie', coach1Cookie)
      .send({ goalTitle: 'Improve sleep quality', habitCount: 3 })
      .expect(202);
    const draftJobId = goalDraftJobResponseSchema.parse(draftStartRes.body).job
      .id;

    let draftResult: GoalDraftJobResponse | null = null;
    for (let i = 0; i < 100; i++) {
      const poll = await http()
        .get(`/coach/goal-drafts/${draftJobId}`)
        .set('Cookie', coach1Cookie)
        .expect(200);
      const parsed = goalDraftJobResponseSchema.parse(poll.body);
      if (parsed.job.status === 'SUCCEEDED') {
        draftResult = parsed;
        break;
      }
      if (parsed.job.status === 'FAILED') {
        throw new Error(parsed.job.lastError ?? 'Goal draft job failed');
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(draftResult?.habits).toHaveLength(3);

    // Coach 2 cannot poll Coach 1's draft job
    await http()
      .get(`/coach/goal-drafts/${draftJobId}`)
      .set('Cookie', coach2Cookie)
      .expect(404);
  }, 30_000);
});
