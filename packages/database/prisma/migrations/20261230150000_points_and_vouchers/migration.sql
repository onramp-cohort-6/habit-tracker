-- CreateEnum
CREATE TYPE "VoucherRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- CreateEnum
CREATE TYPE "PointReason" AS ENUM ('HABIT', 'FULL_WEEK', 'COMEBACK', 'VOUCHER_REQUEST', 'VOUCHER_RETURNED');

-- CreateTable
CREATE TABLE "VoucherSettings" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "isOn" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoucherSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Voucher" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "icon" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "stock" INTEGER NOT NULL,
    "opensOn" DATE NOT NULL,
    "closesOn" DATE,
    "validDays" INTEGER NOT NULL,
    "isOffered" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Voucher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoucherCode" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "voucherId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VoucherCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoucherRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "voucherId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "validDays" INTEGER NOT NULL,
    "status" "VoucherRequestStatus" NOT NULL DEFAULT 'PENDING',
    "code" TEXT,
    "expiresOn" DATE,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoucherRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PointEntry" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reason" "PointReason" NOT NULL,
    "date" DATE NOT NULL,
    "habitId" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PointEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VoucherSettings_organizationId_key" ON "VoucherSettings"("organizationId");

-- CreateIndex
CREATE INDEX "Voucher_organizationId_idx" ON "Voucher"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Voucher_id_organizationId_key" ON "Voucher"("id", "organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "VoucherCode_requestId_key" ON "VoucherCode"("requestId");

-- CreateIndex
CREATE INDEX "VoucherCode_organizationId_idx" ON "VoucherCode"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "VoucherCode_voucherId_code_key" ON "VoucherCode"("voucherId", "code");

-- CreateIndex
CREATE INDEX "VoucherRequest_organizationId_status_createdAt_idx" ON "VoucherRequest"("organizationId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "VoucherRequest_userId_organizationId_idx" ON "VoucherRequest"("userId", "organizationId");

-- CreateIndex
CREATE INDEX "VoucherRequest_voucherId_status_idx" ON "VoucherRequest"("voucherId", "status");

-- CreateIndex
CREATE INDEX "VoucherRequest_decidedById_idx" ON "VoucherRequest"("decidedById");

-- CreateIndex
CREATE INDEX "PointEntry_organizationId_userId_reason_date_idx" ON "PointEntry"("organizationId", "userId", "reason", "date");

-- CreateIndex
CREATE INDEX "PointEntry_userId_idx" ON "PointEntry"("userId");

-- CreateIndex
CREATE INDEX "PointEntry_habitId_idx" ON "PointEntry"("habitId");

-- CreateIndex
CREATE UNIQUE INDEX "PointEntry_requestId_reason_key" ON "PointEntry"("requestId", "reason");

-- AddForeignKey
ALTER TABLE "VoucherSettings" ADD CONSTRAINT "VoucherSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherCode" ADD CONSTRAINT "VoucherCode_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherCode" ADD CONSTRAINT "VoucherCode_voucherId_organizationId_fkey" FOREIGN KEY ("voucherId", "organizationId") REFERENCES "Voucher"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherCode" ADD CONSTRAINT "VoucherCode_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "VoucherRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRequest" ADD CONSTRAINT "VoucherRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRequest" ADD CONSTRAINT "VoucherRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRequest" ADD CONSTRAINT "VoucherRequest_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRequest" ADD CONSTRAINT "VoucherRequest_voucherId_organizationId_fkey" FOREIGN KEY ("voucherId", "organizationId") REFERENCES "Voucher"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRequest" ADD CONSTRAINT "VoucherRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointEntry" ADD CONSTRAINT "PointEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointEntry" ADD CONSTRAINT "PointEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointEntry" ADD CONSTRAINT "PointEntry_userId_organizationId_fkey" FOREIGN KEY ("userId", "organizationId") REFERENCES "OrganizationMembership"("userId", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointEntry" ADD CONSTRAINT "PointEntry_habitId_fkey" FOREIGN KEY ("habitId") REFERENCES "Habit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointEntry" ADD CONSTRAINT "PointEntry_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "VoucherRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Row-Level Security (Docs/02 Layer 2). Default privileges give cadence_app
-- every right on a new table, so take back what no feature needs.

-- Rewards and their switch: everybody in the company reads, the admin writes
ALTER TABLE "public"."VoucherSettings" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."VoucherSettings" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY organization_read ON "public"."VoucherSettings" FOR SELECT TO cadence_app
  USING (true);
CREATE POLICY admin_access ON "public"."VoucherSettings" FOR ALL TO cadence_app
  USING (current_setting('app.current_role', true) = 'ORG_ADMIN')
  WITH CHECK (current_setting('app.current_role', true) = 'ORG_ADMIN');

ALTER TABLE "public"."Voucher" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."Voucher" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY organization_read ON "public"."Voucher" FOR SELECT TO cadence_app
  USING (true);
CREATE POLICY admin_access ON "public"."Voucher" FOR ALL TO cadence_app
  USING (current_setting('app.current_role', true) = 'ORG_ADMIN')
  WITH CHECK (current_setting('app.current_role', true) = 'ORG_ADMIN');

-- Codes: the admin only. A member sees a code on their own approved request
ALTER TABLE "public"."VoucherCode" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."VoucherCode" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY admin_access ON "public"."VoucherCode" FOR ALL TO cadence_app
  USING (current_setting('app.current_role', true) = 'ORG_ADMIN')
  WITH CHECK (current_setting('app.current_role', true) = 'ORG_ADMIN');

-- Requests: the member asks and reads their own, the admin reads and answers
REVOKE DELETE ON TABLE "public"."VoucherRequest" FROM cadence_app;
ALTER TABLE "public"."VoucherRequest" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."VoucherRequest" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY owner_read ON "public"."VoucherRequest" FOR SELECT TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true));
CREATE POLICY owner_ask ON "public"."VoucherRequest" FOR INSERT TO cadence_app
  WITH CHECK (
    "userId" = current_setting('app.current_user_id', true)
    AND "status" = 'PENDING'
    AND "code" IS NULL
  );
CREATE POLICY admin_read ON "public"."VoucherRequest" FOR SELECT TO cadence_app
  USING (current_setting('app.current_role', true) = 'ORG_ADMIN');
CREATE POLICY admin_answer ON "public"."VoucherRequest" FOR UPDATE TO cadence_app
  USING (current_setting('app.current_role', true) = 'ORG_ADMIN')
  WITH CHECK (current_setting('app.current_role', true) = 'ORG_ADMIN');

-- Points: only the member reads them, not the admin or the coach. Lines are
-- never changed or deleted. An admin can add one kind of line without reading
-- it back: the points of a request they declined
REVOKE UPDATE, DELETE ON TABLE "public"."PointEntry" FROM cadence_app;
ALTER TABLE "public"."PointEntry" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "public"."PointEntry" AS RESTRICTIVE FOR ALL TO cadence_app
  USING ("organizationId" = current_setting('app.current_organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.current_organization_id', true));
CREATE POLICY owner_read ON "public"."PointEntry" FOR SELECT TO cadence_app
  USING ("userId" = current_setting('app.current_user_id', true));
CREATE POLICY owner_add ON "public"."PointEntry" FOR INSERT TO cadence_app
  WITH CHECK ("userId" = current_setting('app.current_user_id', true));
CREATE POLICY admin_return ON "public"."PointEntry" FOR INSERT TO cadence_app
  WITH CHECK (
    current_setting('app.current_role', true) = 'ORG_ADMIN'
    AND "reason" = 'VOUCHER_RETURNED'
    AND EXISTS (
      SELECT 1 FROM "public"."VoucherRequest" request
      WHERE request."id" = "PointEntry"."requestId"
        AND request."organizationId" = "PointEntry"."organizationId"
        AND request."userId" = "PointEntry"."userId"
        AND request."points" = "PointEntry"."amount"
        AND request."status" = 'DECLINED'
    )
  );

-- Members cannot read each other's requests, but need to know how many of a
-- voucher are left. This returns numbers only, for the current organization.
CREATE FUNCTION "public".organization_vouchers_taken()
RETURNS TABLE ("voucherId" TEXT, "taken" INTEGER)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT request."voucherId", count(*)::INTEGER
  FROM "public"."VoucherRequest" request
  WHERE request."organizationId" = current_setting('app.current_organization_id', true)
    AND request."status" <> 'DECLINED'
  GROUP BY request."voucherId"
$$;
REVOKE EXECUTE ON FUNCTION "public".organization_vouchers_taken() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public".organization_vouchers_taken() TO cadence_app;
