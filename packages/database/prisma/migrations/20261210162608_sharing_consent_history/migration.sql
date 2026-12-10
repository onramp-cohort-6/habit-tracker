-- DropIndex
DROP INDEX "SharingConsent_userId_key";

-- CreateIndex
CREATE INDEX "SharingConsent_userId_revokedAt_idx" ON "SharingConsent"("userId", "revokedAt");
