-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'LEFT');

-- DropForeignKey
ALTER TABLE "AiJob" DROP CONSTRAINT "AiJob_userId_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "AiRecommendation" DROP CONSTRAINT "AiRecommendation_userId_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "AiWeeklyInsight" DROP CONSTRAINT "AiWeeklyInsight_userId_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "Habit" DROP CONSTRAINT "Habit_userId_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "LifeArea" DROP CONSTRAINT "LifeArea_userId_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "SharingConsent" DROP CONSTRAINT "SharingConsent_userId_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "UserProfile" DROP CONSTRAINT "UserProfile_userId_organizationId_fkey";

-- DropIndex
DROP INDEX "AiWeeklyInsight_userId_weekStartDate_key";

-- DropIndex
DROP INDEX "LifeArea_userId_name_key";

-- DropIndex
DROP INDEX "User_id_organizationId_key";

-- DropIndex
DROP INDEX "UserProfile_userId_key";

-- AlterTable
ALTER TABLE "private"."Session" ADD COLUMN     "activeOrganizationId" TEXT;

-- CreateTable
CREATE TABLE "OrganizationMembership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'MEMBER',
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationMembership_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrganizationMembership_organizationId_status_idx" ON "OrganizationMembership"("organizationId", "status");

-- CreateIndex
CREATE INDEX "OrganizationMembership_userId_status_idx" ON "OrganizationMembership"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OrganizationMembership_userId_organizationId_key" ON "OrganizationMembership"("userId", "organizationId");

-- CreateIndex
CREATE INDEX "Session_activeOrganizationId_idx" ON "private"."Session"("activeOrganizationId");

-- CreateIndex
CREATE INDEX "AiWeeklyInsight_userId_idx" ON "AiWeeklyInsight"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AiWeeklyInsight_userId_organizationId_weekStartDate_key" ON "AiWeeklyInsight"("userId", "organizationId", "weekStartDate");

-- CreateIndex
CREATE INDEX "LifeArea_userId_idx" ON "LifeArea"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "LifeArea_organizationId_userId_name_key" ON "LifeArea"("organizationId", "userId", "name");

-- CreateIndex
CREATE INDEX "UserProfile_userId_idx" ON "UserProfile"("userId");

-- Backfill OrganizationMembership from existing User rows
INSERT INTO "public"."OrganizationMembership" ("id", "userId", "organizationId", "role", "status", "joinedAt", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, u."id", u."organizationId", u."role", 'ACTIVE'::"public"."MembershipStatus", u."createdAt", u."createdAt", u."updatedAt"
FROM "public"."User" u
WHERE u."organizationId" IS NOT NULL
ON CONFLICT ("userId", "organizationId") DO NOTHING;

-- Backfill Session.activeOrganizationId from User.organizationId
UPDATE "private"."Session" s
SET "activeOrganizationId" = u."organizationId"
FROM "public"."User" u
WHERE s."userId" = u."id" AND s."activeOrganizationId" IS NULL AND u."organizationId" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationMembership" ADD CONSTRAINT "OrganizationMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationMembership" ADD CONSTRAINT "OrganizationMembership_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "private"."Session" ADD CONSTRAINT "Session_activeOrganizationId_fkey" FOREIGN KEY ("activeOrganizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LifeArea" ADD CONSTRAINT "LifeArea_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LifeArea" ADD CONSTRAINT "LifeArea_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Habit" ADD CONSTRAINT "Habit_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharingConsent" ADD CONSTRAINT "SharingConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharingConsent" ADD CONSTRAINT "SharingConsent_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiRecommendation" ADD CONSTRAINT "AiRecommendation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiRecommendation" ADD CONSTRAINT "AiRecommendation_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiWeeklyInsight" ADD CONSTRAINT "AiWeeklyInsight_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiWeeklyInsight" ADD CONSTRAINT "AiWeeklyInsight_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiJob" ADD CONSTRAINT "AiJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiJob" ADD CONSTRAINT "AiJob_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS for OrganizationMembership (Docs/02 Layer 2, OHT-44)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."OrganizationMembership" TO cadence_app;
ALTER TABLE "public"."OrganizationMembership" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."OrganizationMembership" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY owner_access ON "public"."OrganizationMembership" FOR ALL TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true))
  WITH CHECK ("userId" = current_setting('app.current_user_id', true));
CREATE POLICY staff_read ON "public"."OrganizationMembership" FOR SELECT TO cadence_app
  USING (current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN'));

-- Update organization_dashboard_* SECURITY DEFINER functions to read ACTIVE MEMBER memberships
CREATE OR REPLACE FUNCTION "public".organization_dashboard_members()
RETURNS TABLE ("userId" TEXT, "name" TEXT, "sharedSince" TIMESTAMP(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT
    member."id",
    CASE WHEN consent."since" IS NOT NULL THEN member."name" END,
    consent."since"
  FROM "public"."OrganizationMembership" membership
  JOIN "public"."User" member ON member."id" = membership."userId"
  LEFT JOIN LATERAL (
    SELECT COALESCE(active."grantedAt", active."createdAt") AS "since"
    FROM "public"."SharingConsent" active
    WHERE active."organizationId" = membership."organizationId"
      AND active."userId" = membership."userId"
      AND active."scope" = 'SUMMARY_ONLY'
      AND active."revokedAt" IS NULL
    ORDER BY active."createdAt" DESC
    LIMIT 1
  ) consent ON TRUE
  WHERE membership."organizationId" = current_setting('app.current_organization_id', true)
    AND membership."role" = 'MEMBER'
    AND membership."status" = 'ACTIVE'
    AND current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN')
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
    AND current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN')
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
    AND current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN')
$$;
