-- AlterEnum
ALTER TYPE "AiJobType" ADD VALUE 'GOAL_DRAFT_HABITS';

-- AlterTable
ALTER TABLE "AiHabitAdjustment" ADD COLUMN     "coachId" TEXT,
ADD COLUMN     "requiresCoachApproval" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "AiJob" ADD COLUMN     "result" JSONB;

-- CreateTable
CREATE TABLE "GoalTemplate" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoalTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoalTemplateHabit" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "lifeAreaId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "frequencyType" "FrequencyType" NOT NULL DEFAULT 'DAILY',
    "frequencyConfig" JSONB,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoalTemplateHabit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GoalTemplate_organizationId_coachId_isArchived_idx" ON "GoalTemplate"("organizationId", "coachId", "isArchived");

-- CreateIndex
CREATE INDEX "GoalTemplate_coachId_idx" ON "GoalTemplate"("coachId");

-- CreateIndex
CREATE INDEX "GoalTemplateHabit_organizationId_idx" ON "GoalTemplateHabit"("organizationId");

-- CreateIndex
CREATE INDEX "GoalTemplateHabit_templateId_idx" ON "GoalTemplateHabit"("templateId");

-- CreateIndex
CREATE INDEX "GoalTemplateHabit_lifeAreaId_idx" ON "GoalTemplateHabit"("lifeAreaId");

-- CreateIndex
CREATE INDEX "AiHabitAdjustment_organizationId_coachId_status_idx" ON "AiHabitAdjustment"("organizationId", "coachId", "status");

-- CreateIndex
CREATE INDEX "AiHabitAdjustment_coachId_idx" ON "AiHabitAdjustment"("coachId");

-- AddForeignKey
ALTER TABLE "GoalTemplate" ADD CONSTRAINT "GoalTemplate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalTemplate" ADD CONSTRAINT "GoalTemplate_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalTemplate" ADD CONSTRAINT "GoalTemplate_coachId_organizationId_fkey" FOREIGN KEY ("coachId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalTemplateHabit" ADD CONSTRAINT "GoalTemplateHabit_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalTemplateHabit" ADD CONSTRAINT "GoalTemplateHabit_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "GoalTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalTemplateHabit" ADD CONSTRAINT "GoalTemplateHabit_lifeAreaId_organizationId_fkey" FOREIGN KEY ("lifeAreaId", "organizationId") REFERENCES "LifeArea"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiHabitAdjustment" ADD CONSTRAINT "AiHabitAdjustment_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Helper: verified member cross-org self-read (Docs/08 Q4, OHT-51)
-- Returns true only when the transaction explicitly opts into cross-org member
-- read mode and the caller holds an ACTIVE MEMBER membership in an ACTIVE org.
CREATE FUNCTION "public".member_has_active_membership(target_org_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT
    current_setting('app.member_cross_org_read', true) = 'true'
    AND current_setting('app.current_role', true) = 'MEMBER'
    AND EXISTS (
      SELECT 1
      FROM "public"."OrganizationMembership" m
      JOIN "public"."Organization" o ON o."id" = m."organizationId"
      WHERE m."userId" = current_setting('app.current_user_id', true)
        AND m."organizationId" = target_org_id
        AND m."role" = 'MEMBER'
        AND m."status" = 'ACTIVE'
        AND o."status" = 'ACTIVE'
    )
$$;
REVOKE EXECUTE ON FUNCTION "public".member_has_active_membership(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public".member_has_active_membership(TEXT) TO cadence_app;

-- Split RESTRICTIVE tenant_isolation into SELECT (allows verified member cross-org
-- self-reads) and strict single-org INSERT / UPDATE / DELETE on Habit, HabitCheckIn,
-- Goal, and LifeArea.

DROP POLICY tenant_isolation ON "public"."Habit";
CREATE POLICY tenant_isolation_select ON "public"."Habit" AS RESTRICTIVE FOR SELECT TO cadence_app
  USING (
    "organizationId" = current_setting('app.current_organization_id', true)
    OR "public".member_has_active_membership("organizationId")
  );
CREATE POLICY tenant_isolation_insert ON "public"."Habit" AS RESTRICTIVE FOR INSERT TO cadence_app
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_update ON "public"."Habit" AS RESTRICTIVE FOR UPDATE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_delete ON "public"."Habit" AS RESTRICTIVE FOR DELETE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true));

DROP POLICY tenant_isolation ON "public"."HabitCheckIn";
CREATE POLICY tenant_isolation_select ON "public"."HabitCheckIn" AS RESTRICTIVE FOR SELECT TO cadence_app
  USING (
    "organizationId" = current_setting('app.current_organization_id', true)
    OR "public".member_has_active_membership("organizationId")
  );
CREATE POLICY tenant_isolation_insert ON "public"."HabitCheckIn" AS RESTRICTIVE FOR INSERT TO cadence_app
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_update ON "public"."HabitCheckIn" AS RESTRICTIVE FOR UPDATE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_delete ON "public"."HabitCheckIn" AS RESTRICTIVE FOR DELETE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true));

DROP POLICY tenant_isolation ON "public"."Goal";
CREATE POLICY tenant_isolation_select ON "public"."Goal" AS RESTRICTIVE FOR SELECT TO cadence_app
  USING (
    "organizationId" = current_setting('app.current_organization_id', true)
    OR "public".member_has_active_membership("organizationId")
  );
CREATE POLICY tenant_isolation_insert ON "public"."Goal" AS RESTRICTIVE FOR INSERT TO cadence_app
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_update ON "public"."Goal" AS RESTRICTIVE FOR UPDATE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_delete ON "public"."Goal" AS RESTRICTIVE FOR DELETE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true));

DROP POLICY tenant_isolation ON "public"."LifeArea";
CREATE POLICY tenant_isolation_select ON "public"."LifeArea" AS RESTRICTIVE FOR SELECT TO cadence_app
  USING (
    "organizationId" = current_setting('app.current_organization_id', true)
    OR "public".member_has_active_membership("organizationId")
  );
CREATE POLICY tenant_isolation_insert ON "public"."LifeArea" AS RESTRICTIVE FOR INSERT TO cadence_app
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_update ON "public"."LifeArea" AS RESTRICTIVE FOR UPDATE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_delete ON "public"."LifeArea" AS RESTRICTIVE FOR DELETE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true));

-- Tighten AiHabitAdjustment RLS for member vs assigning coach vs background jobs (OHT-51)
DROP POLICY tenant_isolation ON "public"."AiHabitAdjustment";
CREATE POLICY tenant_isolation ON "public"."AiHabitAdjustment" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY owner_access ON "public"."AiHabitAdjustment" FOR ALL TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true))
  WITH CHECK ("userId" = current_setting('app.current_user_id', true));
CREATE POLICY coach_assigned_access ON "public"."AiHabitAdjustment" FOR ALL TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
    AND EXISTS (
      SELECT 1 FROM "public"."CoachMemberAssignment" assignment
      WHERE assignment."organizationId" = "AiHabitAdjustment"."organizationId"
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."memberId" = "AiHabitAdjustment"."userId"
        AND assignment."unassignedAt" IS NULL
    )
  )
  WITH CHECK (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
    AND EXISTS (
      SELECT 1 FROM "public"."CoachMemberAssignment" assignment
      WHERE assignment."organizationId" = "AiHabitAdjustment"."organizationId"
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."memberId" = "AiHabitAdjustment"."userId"
        AND assignment."unassignedAt" IS NULL
    )
  );
CREATE POLICY job_access ON "public"."AiHabitAdjustment" FOR ALL TO cadence_app
  USING (current_setting('app.current_role', true) = '')
  WITH CHECK (current_setting('app.current_role', true) = '');

-- Grants and Row-Level Security for GoalTemplate and GoalTemplateHabit (OHT-51)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."GoalTemplate" TO cadence_app;
ALTER TABLE "public"."GoalTemplate" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."GoalTemplate" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY coach_access ON "public"."GoalTemplate" FOR ALL TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
  )
  WITH CHECK (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."GoalTemplateHabit" TO cadence_app;
ALTER TABLE "public"."GoalTemplateHabit" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."GoalTemplateHabit" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY coach_access ON "public"."GoalTemplateHabit" FOR ALL TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND EXISTS (
      SELECT 1 FROM "public"."GoalTemplate" t
      WHERE t."id" = "GoalTemplateHabit"."templateId"
        AND t."organizationId" = "GoalTemplateHabit"."organizationId"
        AND t."coachId" = current_setting('app.current_user_id', true)
    )
  )
  WITH CHECK (
    current_setting('app.current_role', true) = 'COACH'
    AND EXISTS (
      SELECT 1 FROM "public"."GoalTemplate" t
      WHERE t."id" = "GoalTemplateHabit"."templateId"
        AND t."organizationId" = "GoalTemplateHabit"."organizationId"
        AND t."coachId" = current_setting('app.current_user_id', true)
    )
  );
