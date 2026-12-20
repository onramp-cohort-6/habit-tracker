-- Row-Level Security for tenant-scoped tables (Docs/02 Layer 2, OHT-15).
--
-- The API connects as a superuser, which bypasses RLS. Tenant-scoped work runs
-- through PrismaService.withTenantContext(), which sets the transaction-local
-- settings below and switches to the cadence_app role for that transaction,
-- so these policies apply to it:
--   app.current_organization_id, app.current_user_id, app.current_role

-- Role used by withTenantContext (no login; the API switches to it)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cadence_app') THEN
    CREATE ROLE cadence_app NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA "public" TO cadence_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "public" TO cadence_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA "public"
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO cadence_app;

-- Organization isolation: rows of other tenants are invisible and unwritable
ALTER TABLE "public"."UserProfile" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."UserProfile" FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));

ALTER TABLE "public"."SharingConsent" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."SharingConsent" FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));

ALTER TABLE "public"."AiRecommendation" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."AiRecommendation" FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));

ALTER TABLE "public"."AiHabitAdjustment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."AiHabitAdjustment" FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));

ALTER TABLE "public"."AiWeeklyInsight" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."AiWeeklyInsight" FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));

ALTER TABLE "public"."AiProgramInsight" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."AiProgramInsight" FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));

ALTER TABLE "public"."AiJob" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."AiJob" FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));

-- Raw habits and check-ins: organization isolation (restrictive, always
-- applies) AND either the owning member, or a COACH / ORG_ADMIN reading a
-- member who has an active FULL_HABITS consent. SUMMARY_ONLY never exposes
-- raw rows; SUPER_ADMIN has no organization and so sees nothing.
ALTER TABLE "public"."Habit" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."Habit" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY owner_access ON "public"."Habit" FOR ALL TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true))
  WITH CHECK ("userId" = current_setting('app.current_user_id', true));
CREATE POLICY consented_read ON "public"."Habit" FOR SELECT TO cadence_app
  USING (
    current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN')
    AND EXISTS (
      SELECT 1 FROM "public"."SharingConsent" consent
      WHERE consent."organizationId" = "Habit"."organizationId"
        AND consent."userId" = "Habit"."userId"
        AND consent."scope" = 'FULL_HABITS'
        AND consent."revokedAt" IS NULL
    )
  );

ALTER TABLE "public"."HabitCheckIn" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."HabitCheckIn" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY owner_access ON "public"."HabitCheckIn" FOR ALL TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true))
  WITH CHECK ("userId" = current_setting('app.current_user_id', true));
CREATE POLICY consented_read ON "public"."HabitCheckIn" FOR SELECT TO cadence_app
  USING (
    current_setting('app.current_role', true) IN ('COACH', 'ORG_ADMIN')
    AND EXISTS (
      SELECT 1 FROM "public"."SharingConsent" consent
      WHERE consent."organizationId" = "HabitCheckIn"."organizationId"
        AND consent."userId" = "HabitCheckIn"."userId"
        AND consent."scope" = 'FULL_HABITS'
        AND consent."revokedAt" IS NULL
    )
  );
