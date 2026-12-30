-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('COACH_UPDATE', 'IDEAS_READY', 'WEEKLY_INSIGHT', 'EASIER_VERSION', 'VOUCHER', 'DAILY_REMINDER', 'APPROVAL_WAITING', 'MEMBER_JOINED');

-- CreateEnum
CREATE TYPE "NotificationTone" AS ENUM ('CHIME', 'DROP', 'BELL');

-- CreateEnum
CREATE TYPE "BellStyle" AS ENUM ('NUMBER', 'DOT', 'NONE');

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "isSilent" BOOLEAN NOT NULL DEFAULT false,
    "dedupeKey" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channels" JSONB NOT NULL,
    "soundOn" BOOLEAN NOT NULL DEFAULT true,
    "tone" "NotificationTone" NOT NULL DEFAULT 'CHIME',
    "bellStyle" "BellStyle" NOT NULL DEFAULT 'NUMBER',
    "quietFrom" TEXT,
    "quietUntil" TEXT,
    "reminderAt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Notification_organizationId_userId_readAt_idx" ON "Notification"("organizationId", "userId", "readAt");

-- CreateIndex
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt");

-- CreateIndex
CREATE INDEX "NotificationPreference_organizationId_idx" ON "NotificationPreference"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_userId_organizationId_key" ON "NotificationPreference"("userId", "organizationId");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row-Level Security (Docs/02 Layer 2): people reach only their own rows, in
-- the organization of the transaction. A member can also read their own rows
-- from their other organizations, like the unified Today. Background jobs run
-- with the recipient's id, so the same policy covers them.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."Notification" TO cadence_app;
ALTER TABLE "public"."Notification" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_select ON "public"."Notification" AS RESTRICTIVE FOR SELECT TO cadence_app
  USING (
    "organizationId" = current_setting('app.current_organization_id', true)
    OR "public".member_has_active_membership("organizationId")
  );
CREATE POLICY tenant_isolation_insert ON "public"."Notification" AS RESTRICTIVE FOR INSERT TO cadence_app
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_update ON "public"."Notification" AS RESTRICTIVE FOR UPDATE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY tenant_isolation_delete ON "public"."Notification" AS RESTRICTIVE FOR DELETE TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY owner_access ON "public"."Notification" FOR ALL TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true))
  WITH CHECK ("userId" = current_setting('app.current_user_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."NotificationPreference" TO cadence_app;
ALTER TABLE "public"."NotificationPreference" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."NotificationPreference" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY owner_access ON "public"."NotificationPreference" FOR ALL TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true))
  WITH CHECK ("userId" = current_setting('app.current_user_id', true));
