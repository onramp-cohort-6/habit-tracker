-- AlterTable
ALTER TABLE "AiProgramInsight" ADD COLUMN     "coachId" TEXT;

-- AlterTable
ALTER TABLE "Habit" ADD COLUMN     "coachId" TEXT,
ADD COLUMN     "goalId" TEXT;

-- AlterTable
ALTER TABLE "OrganizationInvite" ADD COLUMN     "coachId" TEXT;

-- AlterTable
ALTER TABLE "SharingConsent" ADD COLUMN     "coachId" TEXT;

-- CreateTable
CREATE TABLE "CoachMemberAssignment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "coachId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassignedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachMemberAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Goal" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "coachId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachMemberAssignment_organizationId_coachId_unassignedAt_idx" ON "CoachMemberAssignment"("organizationId", "coachId", "unassignedAt");

-- CreateIndex
CREATE INDEX "CoachMemberAssignment_organizationId_memberId_unassignedAt_idx" ON "CoachMemberAssignment"("organizationId", "memberId", "unassignedAt");

-- CreateIndex
CREATE INDEX "CoachMemberAssignment_coachId_idx" ON "CoachMemberAssignment"("coachId");

-- CreateIndex
CREATE INDEX "CoachMemberAssignment_memberId_idx" ON "CoachMemberAssignment"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "CoachMemberAssignment_organizationId_coachId_memberId_key" ON "CoachMemberAssignment"("organizationId", "coachId", "memberId");

-- CreateIndex
CREATE INDEX "Goal_organizationId_userId_isArchived_idx" ON "Goal"("organizationId", "userId", "isArchived");

-- CreateIndex
CREATE INDEX "Goal_organizationId_coachId_idx" ON "Goal"("organizationId", "coachId");

-- CreateIndex
CREATE INDEX "Goal_userId_idx" ON "Goal"("userId");

-- CreateIndex
CREATE INDEX "Goal_coachId_idx" ON "Goal"("coachId");

-- CreateIndex
CREATE UNIQUE INDEX "Goal_id_organizationId_userId_key" ON "Goal"("id", "organizationId", "userId");

-- CreateIndex
CREATE INDEX "AiProgramInsight_organizationId_coachId_periodStart_idx" ON "AiProgramInsight"("organizationId", "coachId", "periodStart" DESC);

-- CreateIndex
CREATE INDEX "AiProgramInsight_coachId_idx" ON "AiProgramInsight"("coachId");

-- CreateIndex
CREATE INDEX "Habit_organizationId_coachId_idx" ON "Habit"("organizationId", "coachId");

-- CreateIndex
CREATE INDEX "Habit_goalId_idx" ON "Habit"("goalId");

-- CreateIndex
CREATE INDEX "Habit_coachId_idx" ON "Habit"("coachId");

-- CreateIndex
CREATE INDEX "OrganizationInvite_coachId_idx" ON "OrganizationInvite"("coachId");

-- CreateIndex
CREATE INDEX "SharingConsent_organizationId_coachId_revokedAt_idx" ON "SharingConsent"("organizationId", "coachId", "revokedAt");

-- CreateIndex
CREATE INDEX "SharingConsent_organizationId_userId_coachId_revokedAt_idx" ON "SharingConsent"("organizationId", "userId", "coachId", "revokedAt");

-- CreateIndex
CREATE INDEX "SharingConsent_coachId_idx" ON "SharingConsent"("coachId");

-- AddForeignKey
ALTER TABLE "OrganizationInvite" ADD CONSTRAINT "OrganizationInvite_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachMemberAssignment" ADD CONSTRAINT "CoachMemberAssignment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachMemberAssignment" ADD CONSTRAINT "CoachMemberAssignment_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachMemberAssignment" ADD CONSTRAINT "CoachMemberAssignment_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachMemberAssignment" ADD CONSTRAINT "CoachMemberAssignment_coachId_organizationId_fkey" FOREIGN KEY ("coachId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachMemberAssignment" ADD CONSTRAINT "CoachMemberAssignment_memberId_organizationId_fkey" FOREIGN KEY ("memberId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharingConsent" ADD CONSTRAINT "SharingConsent_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiProgramInsight" ADD CONSTRAINT "AiProgramInsight_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill existing plain-text profile goals into the first-class Goal table
INSERT INTO "public"."Goal" ("id", "organizationId", "userId", "coachId", "title", "isArchived", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, p."organizationId", p."userId", NULL, trim(g.title), false, p."createdAt", p."updatedAt"
FROM "public"."UserProfile" p
CROSS JOIN LATERAL unnest(p."goals") AS g(title)
WHERE trim(g.title) <> '';

-- Grants and Row-Level Security for CoachMemberAssignment (OHT-48)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."CoachMemberAssignment" TO cadence_app;
ALTER TABLE "public"."CoachMemberAssignment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."CoachMemberAssignment" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY admin_access ON "public"."CoachMemberAssignment" FOR ALL TO cadence_app
  USING (current_setting('app.current_role', true) = 'ORG_ADMIN')
  WITH CHECK (current_setting('app.current_role', true) = 'ORG_ADMIN');
CREATE POLICY coach_read ON "public"."CoachMemberAssignment" FOR SELECT TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
  );
CREATE POLICY member_read ON "public"."CoachMemberAssignment" FOR SELECT TO cadence_app
  USING ("memberId" = current_setting('app.current_user_id', true));

-- Grants and Row-Level Security for Goal (OHT-48)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."Goal" TO cadence_app;
ALTER TABLE "public"."Goal" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."Goal" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY owner_access ON "public"."Goal" FOR ALL TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true))
  WITH CHECK ("userId" = current_setting('app.current_user_id', true));
CREATE POLICY coach_assigned_access ON "public"."Goal" FOR ALL TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
    AND EXISTS (
      SELECT 1 FROM "public"."CoachMemberAssignment" assignment
      WHERE assignment."organizationId" = "Goal"."organizationId"
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."memberId" = "Goal"."userId"
        AND assignment."unassignedAt" IS NULL
    )
  )
  WITH CHECK (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
    AND EXISTS (
      SELECT 1 FROM "public"."CoachMemberAssignment" assignment
      WHERE assignment."organizationId" = "Goal"."organizationId"
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."memberId" = "Goal"."userId"
        AND assignment."unassignedAt" IS NULL
    )
  );
CREATE POLICY coach_consented_read ON "public"."Goal" FOR SELECT TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" IS NULL
    AND EXISTS (
      SELECT 1 FROM "public"."CoachMemberAssignment" assignment
      WHERE assignment."organizationId" = "Goal"."organizationId"
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."memberId" = "Goal"."userId"
        AND assignment."unassignedAt" IS NULL
    )
    AND EXISTS (
      SELECT 1 FROM "public"."SharingConsent" consent
      WHERE consent."organizationId" = "Goal"."organizationId"
        AND consent."userId" = "Goal"."userId"
        AND consent."coachId" = current_setting('app.current_user_id', true)
        AND consent."scope" = 'FULL_HABITS'
        AND consent."revokedAt" IS NULL
    )
  );

-- Update Habit RLS for per-coach roster and assigned habits (OHT-48)
DROP POLICY consented_read ON "public"."Habit";
CREATE POLICY coach_assigned_access ON "public"."Habit" FOR ALL TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
    AND EXISTS (
      SELECT 1 FROM "public"."CoachMemberAssignment" assignment
      WHERE assignment."organizationId" = "Habit"."organizationId"
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."memberId" = "Habit"."userId"
        AND assignment."unassignedAt" IS NULL
    )
  )
  WITH CHECK (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
    AND EXISTS (
      SELECT 1 FROM "public"."CoachMemberAssignment" assignment
      WHERE assignment."organizationId" = "Habit"."organizationId"
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."memberId" = "Habit"."userId"
        AND assignment."unassignedAt" IS NULL
    )
  );
CREATE POLICY consented_read ON "public"."Habit" FOR SELECT TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" IS NULL
    AND EXISTS (
      SELECT 1 FROM "public"."CoachMemberAssignment" assignment
      WHERE assignment."organizationId" = "Habit"."organizationId"
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."memberId" = "Habit"."userId"
        AND assignment."unassignedAt" IS NULL
    )
    AND EXISTS (
      SELECT 1 FROM "public"."SharingConsent" consent
      WHERE consent."organizationId" = "Habit"."organizationId"
        AND consent."userId" = "Habit"."userId"
        AND consent."coachId" = current_setting('app.current_user_id', true)
        AND consent."scope" = 'FULL_HABITS'
        AND consent."revokedAt" IS NULL
    )
  );

-- Update HabitCheckIn RLS for per-coach roster and assigned habits (OHT-48)
DROP POLICY consented_read ON "public"."HabitCheckIn";
CREATE POLICY coach_assigned_read ON "public"."HabitCheckIn" FOR SELECT TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND EXISTS (
      SELECT 1 FROM "public"."Habit" habit
      JOIN "public"."CoachMemberAssignment" assignment
        ON assignment."organizationId" = habit."organizationId"
        AND assignment."memberId" = habit."userId"
      WHERE habit."id" = "HabitCheckIn"."habitId"
        AND habit."organizationId" = "HabitCheckIn"."organizationId"
        AND habit."coachId" = current_setting('app.current_user_id', true)
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."unassignedAt" IS NULL
    )
  );
CREATE POLICY consented_read ON "public"."HabitCheckIn" FOR SELECT TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND EXISTS (
      SELECT 1 FROM "public"."Habit" habit
      JOIN "public"."CoachMemberAssignment" assignment
        ON assignment."organizationId" = habit."organizationId"
        AND assignment."memberId" = habit."userId"
      JOIN "public"."SharingConsent" consent
        ON consent."organizationId" = habit."organizationId"
        AND consent."userId" = habit."userId"
      WHERE habit."id" = "HabitCheckIn"."habitId"
        AND habit."organizationId" = "HabitCheckIn"."organizationId"
        AND habit."coachId" IS NULL
        AND assignment."coachId" = current_setting('app.current_user_id', true)
        AND assignment."unassignedAt" IS NULL
        AND consent."coachId" = current_setting('app.current_user_id', true)
        AND consent."scope" = 'FULL_HABITS'
        AND consent."revokedAt" IS NULL
    )
  );

-- Scope AiProgramInsight RLS per coach (COACH) or org-wide (ORG_ADMIN) (OHT-48)
DROP POLICY tenant_isolation ON "public"."AiProgramInsight";
CREATE POLICY tenant_isolation ON "public"."AiProgramInsight" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY coach_access ON "public"."AiProgramInsight" FOR ALL TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
  )
  WITH CHECK (
    current_setting('app.current_role', true) = 'COACH'
    AND "coachId" = current_setting('app.current_user_id', true)
  );
CREATE POLICY admin_access ON "public"."AiProgramInsight" FOR ALL TO cadence_app
  USING (
    current_setting('app.current_role', true) = 'ORG_ADMIN'
    AND "coachId" IS NULL
  )
  WITH CHECK (
    current_setting('app.current_role', true) = 'ORG_ADMIN'
    AND "coachId" IS NULL
  );
CREATE POLICY job_access ON "public"."AiProgramInsight" FOR ALL TO cadence_app
  USING (
    current_setting('app.current_role', true) = ''
    AND ("coachId" IS NULL OR "coachId" = current_setting('app.current_user_id', true))
  )
  WITH CHECK (
    current_setting('app.current_role', true) = ''
    AND ("coachId" IS NULL OR "coachId" = current_setting('app.current_user_id', true))
  );

-- Scope organization_dashboard_* SECURITY DEFINER functions:
-- - ORG_ADMIN: all ACTIVE MEMBERs in the org; names/sharedSince stay NULL (k >= 5 anonymous)
-- - COACH: only ACTIVE MEMBERs actively assigned to that coach; names shown only with per-coach consent
CREATE OR REPLACE FUNCTION "public".organization_dashboard_members()
RETURNS TABLE ("userId" TEXT, "name" TEXT, "sharedSince" TIMESTAMP(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT
    member."id",
    CASE
      WHEN current_setting('app.current_role', true) = 'COACH'
        AND consent."since" IS NOT NULL
      THEN member."name"
    END,
    CASE
      WHEN current_setting('app.current_role', true) = 'COACH'
      THEN consent."since"
    END
  FROM "public"."OrganizationMembership" membership
  JOIN "public"."User" member ON member."id" = membership."userId"
  LEFT JOIN LATERAL (
    SELECT COALESCE(active."grantedAt", active."createdAt") AS "since"
    FROM "public"."SharingConsent" active
    WHERE active."organizationId" = membership."organizationId"
      AND active."userId" = membership."userId"
      AND active."coachId" = current_setting('app.current_user_id', true)
      AND active."scope" IN ('SUMMARY_ONLY', 'FULL_HABITS')
      AND active."revokedAt" IS NULL
    ORDER BY active."createdAt" DESC
    LIMIT 1
  ) consent ON TRUE
  WHERE membership."organizationId" = current_setting('app.current_organization_id', true)
    AND membership."role" = 'MEMBER'
    AND membership."status" = 'ACTIVE'
    AND (
      current_setting('app.current_role', true) = 'ORG_ADMIN'
      OR (
        current_setting('app.current_role', true) = 'COACH'
        AND EXISTS (
          SELECT 1 FROM "public"."CoachMemberAssignment" assignment
          WHERE assignment."organizationId" = membership."organizationId"
            AND assignment."coachId" = current_setting('app.current_user_id', true)
            AND assignment."memberId" = membership."userId"
            AND assignment."unassignedAt" IS NULL
        )
      )
    )
$$;

CREATE OR REPLACE FUNCTION "public".organization_dashboard_habits()
RETURNS TABLE (
  "id" TEXT,
  "userId" TEXT,
  "lifeAreaId" TEXT,
  "isArchived" BOOLEAN,
  "frequencyType" TEXT,
  "frequencyConfig" JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT
    habit."id",
    habit."userId",
    habit."lifeAreaId",
    habit."isArchived",
    habit."frequencyType"::TEXT,
    habit."frequencyConfig"
  FROM "public"."Habit" habit
  JOIN "public"."OrganizationMembership" membership
    ON membership."userId" = habit."userId"
    AND membership."organizationId" = habit."organizationId"
  WHERE habit."organizationId" = current_setting('app.current_organization_id', true)
    AND membership."role" = 'MEMBER'
    AND membership."status" = 'ACTIVE'
    AND (
      current_setting('app.current_role', true) = 'ORG_ADMIN'
      OR (
        current_setting('app.current_role', true) = 'COACH'
        AND EXISTS (
          SELECT 1 FROM "public"."CoachMemberAssignment" assignment
          WHERE assignment."organizationId" = habit."organizationId"
            AND assignment."coachId" = current_setting('app.current_user_id', true)
            AND assignment."memberId" = habit."userId"
            AND assignment."unassignedAt" IS NULL
        )
      )
    )
$$;

CREATE OR REPLACE FUNCTION "public".organization_dashboard_check_ins(from_date DATE, to_date DATE)
RETURNS TABLE ("userId" TEXT, "habitId" TEXT, "checkInDate" DATE, "status" TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT
    check_in."userId",
    check_in."habitId",
    check_in."checkInDate",
    check_in."status"::TEXT
  FROM "public"."HabitCheckIn" check_in
  JOIN "public"."OrganizationMembership" membership
    ON membership."userId" = check_in."userId"
    AND membership."organizationId" = check_in."organizationId"
  WHERE check_in."organizationId" = current_setting('app.current_organization_id', true)
    AND check_in."checkInDate" BETWEEN from_date AND to_date
    AND membership."role" = 'MEMBER'
    AND membership."status" = 'ACTIVE'
    AND (
      current_setting('app.current_role', true) = 'ORG_ADMIN'
      OR (
        current_setting('app.current_role', true) = 'COACH'
        AND EXISTS (
          SELECT 1 FROM "public"."CoachMemberAssignment" assignment
          WHERE assignment."organizationId" = check_in."organizationId"
            AND assignment."coachId" = current_setting('app.current_user_id', true)
            AND assignment."memberId" = check_in."userId"
            AND assignment."unassignedAt" IS NULL
        )
      )
    )
$$;
