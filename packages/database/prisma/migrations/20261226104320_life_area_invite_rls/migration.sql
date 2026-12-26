-- Finishes Row-Level Security coverage (Docs/02 Layer 2, OHT-34): the two
-- organization tables left out of 20261220125512_rls_policies, and the only
-- way for a coach's transaction to read data for the anonymised dashboard.

-- Life areas: everyone in the organization reads the shared ones (no userId);
-- a private one belongs to its member alone, for reads and writes. Shared areas
-- are created at signup, outside the tenant role, so nobody can change them here.
ALTER TABLE "public"."LifeArea" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."LifeArea" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY shared_read ON "public"."LifeArea" FOR SELECT TO cadence_app
  USING ("userId" IS NULL);
CREATE POLICY owner_access ON "public"."LifeArea" FOR ALL TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true))
  WITH CHECK ("userId" = current_setting('app.current_user_id', true));

-- Invites: only the organization's coaches and admins. Accepting one happens at
-- signup, before there is a tenant, so it runs outside the tenant role.
ALTER TABLE "public"."OrganizationInvite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."OrganizationInvite" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY staff_access ON "public"."OrganizationInvite" FOR ALL TO cadence_app
  USING (current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN'))
  WITH CHECK (current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN'));

-- Organization dashboard: RLS hides habits and check-ins from coaches, but the
-- averages need every member's. These functions run as their owner (SECURITY
-- DEFINER), so they are deliberately narrow: they take no organization argument
-- (it comes from the transaction's tenant settings), return nothing unless the
-- caller is a coach or admin, and never return a habit title, a note, an email,
-- or the name of a member who has not shared their summary.
CREATE FUNCTION "public".organization_dashboard_members()
RETURNS TABLE ("userId" TEXT, "name" TEXT, "sharedSince" TIMESTAMP(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT
    member."id",
    CASE WHEN consent."since" IS NOT NULL THEN member."name" END,
    consent."since"
  FROM "public"."User" member
  LEFT JOIN LATERAL (
    SELECT COALESCE(active."grantedAt", active."createdAt") AS "since"
    FROM "public"."SharingConsent" active
    WHERE active."organizationId" = member."organizationId"
      AND active."userId" = member."id"
      AND active."scope" = 'SUMMARY_ONLY'
      AND active."revokedAt" IS NULL
    ORDER BY active."createdAt" DESC
    LIMIT 1
  ) consent ON TRUE
  WHERE member."organizationId" = current_setting('app.current_organization_id', true)
    AND member."role" = 'MEMBER'
    AND current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN')
$$;

CREATE FUNCTION "public".organization_dashboard_habits()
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
  JOIN "public"."User" member
    ON member."id" = habit."userId"
    AND member."organizationId" = habit."organizationId"
  WHERE habit."organizationId" = current_setting('app.current_organization_id', true)
    AND member."role" = 'MEMBER'
    AND current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN')
$$;

CREATE FUNCTION "public".organization_dashboard_check_ins(from_date DATE, to_date DATE)
RETURNS TABLE ("userId" TEXT, "habitId" TEXT, "checkInDate" DATE, "status" TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT
    check_in."userId",
    check_in."habitId",
    check_in."checkInDate",
    check_in."status"::TEXT
  FROM "public"."HabitCheckIn" check_in
  JOIN "public"."User" member
    ON member."id" = check_in."userId"
    AND member."organizationId" = check_in."organizationId"
  WHERE check_in."organizationId" = current_setting('app.current_organization_id', true)
    AND check_in."checkInDate" BETWEEN from_date AND to_date
    AND member."role" = 'MEMBER'
    AND current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN')
$$;

-- Postgres lets everyone execute a new function by default
REVOKE EXECUTE ON FUNCTION
  "public".organization_dashboard_members(),
  "public".organization_dashboard_habits(),
  "public".organization_dashboard_check_ins(DATE, DATE)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  "public".organization_dashboard_members(),
  "public".organization_dashboard_habits(),
  "public".organization_dashboard_check_ins(DATE, DATE)
TO cadence_app;
